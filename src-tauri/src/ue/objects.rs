//! Walks a running Unreal game's object table and name pool. Layouts are the defaults for 64-bit
//! shipping builds of UE 4.25 to 5.x; `attach` sanity-checks them before anything is used, and the
//! property layout (it changed in 5.3) is picked by looking at the first property read. UE 4.22 and
//! older (`old`) keep names in an array of entries and properties as objects (UProperty).

use super::{mem::Proc, symbols};
use std::{collections::HashMap, path::Path};

const CHUNK: u64 = 64 * 1024;
const ITEM_SIZE: u64 = 0x18; // FUObjectItem: Object, Flags, ClusterRootIndex, SerialNumber
// UObjectBase
const OBJ_CLASS: u64 = 0x10;
const OBJ_NAME: u64 = 0x18;
const OBJ_OUTER: u64 = 0x20;
// UStruct (after UField::Next and FStructBaseChain)
const STRUCT_SUPER: u64 = 0x40;
const STRUCT_CHILD_PROPS: u64 = 0x50;
// FField / FProperty / FBoolProperty
const FIELD_CLASS: u64 = 0x08;
// UE 4.22 and older: UStruct::Children (UFields: properties and functions), UField::Next,
// UProperty::Offset_Internal and UBoolProperty::ByteOffset (then ByteMask).
const OLD_CHILDREN: u64 = 0x48;
const OLD_NEXT: u64 = 0x28;
const OLD_OFFSET: u64 = 0x44;
const OLD_BOOL_BYTE: u64 = 0x71;
/// Entries per chunk of the old name array.
const OLD_NAME_CHUNK: u64 = 16384;

/// Where FField and FProperty keep their parts: (Next, Name, Offset_Internal, FBoolProperty::ByteOffset).
/// UE 5.3+ stores the owner in 8 bytes; 4.25 to 5.2 used 16 (a pointer and a flag).
#[derive(Clone, Copy)]
struct FieldLayout(u64, u64, u64, u64);
const LAYOUT_5_3: FieldLayout = FieldLayout(0x18, 0x20, 0x44, 0x71);
const LAYOUT_4_25: FieldLayout = FieldLayout(0x20, 0x28, 0x4C, 0x79);

/// A reflected property: where it lives inside an object and what type it is.
#[derive(Debug, Clone)]
pub struct Prop {
    pub name: String,
    /// FField class name, e.g. "FloatProperty", "BoolProperty", "ObjectProperty"
    pub kind: String,
    pub offset: i32,
    pub bool_byte: u8,
    pub bool_mask: u8,
    /// Class that declares it
    pub owner: String,
}

pub struct Ue {
    pub p: Proc,
    objects: u64,
    names: u64,
    /// UObject::ProcessEvent, for calling script functions (0 if not found).
    pub process_event: u64,
    name_cache: std::sync::Mutex<HashMap<u32, String>>,
    layout: std::sync::OnceLock<FieldLayout>,
    /// UE 4.22 or older: names in TNameEntryArray, properties as UProperty objects.
    old: bool,
    /// How much earlier than usual UStruct's parts are: 0x10 when the build leaves out
    /// FStructBaseChain (some shipping builds do), else 0.
    struct_shift: std::sync::OnceLock<u64>,
    /// UE 5.8 moved things in the object table: the count sits right after the chunk list
    /// (+0x18 instead of +0x24) and each item starts with its flags, the object at +8.
    new_table: bool,
}

impl Ue {
    /// Attaches to a UE5 game process whose engine modules have .pdb files next to them.
    pub fn attach(pid: u32) -> Result<Ue, String> {
        let p = Proc::open(pid)?;
        let (core_uobj, cu_path) = p.module("-CoreUObject-").ok_or("CoreUObject module not loaded (not an Unreal game?)")?;
        let (core, c_path) = p.module("-Core-").ok_or("Core module not loaded")?;
        let rva = |path: &Path, sym: &str| symbols::find_rva(&path.with_extension("pdb"), sym);
        let ue = Ue {
            objects: core_uobj + rva(&cu_path, "GUObjectArray")? as u64,
            names: core + rva(&c_path, "NamePoolData")? as u64,
            process_event: rva(&cu_path, "ProcessEvent@UObject@@").map_or(0, |r| core_uobj + r as u64),
            p,
            name_cache: Default::default(),
            layout: Default::default(),
            old: false,
            struct_shift: Default::default(),
            new_table: false,
        };
        // FName 0 is always "None"; if not, the layout guesses are wrong for this game.
        match ue.fname(0).as_deref() {
            Some("None") => Ok(ue),
            other => Err(format!("Unexpected name pool layout (name 0 = {other:?})")),
        }
    }

    /// Attaches to a UE5 game without debug symbols: the tables are found by their layout in the
    /// main module (`module` is part of its file name) and checked by reading known names back.
    pub fn attach_scan(pid: u32, module: &str) -> Result<Ue, String> {
        let p = Proc::open(pid)?;
        let (base, _) = p.module(module).ok_or("game module not loaded")?;
        let (objs, names) = super::scan::find_tables(&p, base);
        let mut ue = Ue { p, objects: 0, names: 0, process_event: 0, name_cache: Default::default(), layout: Default::default(), old: false, struct_shift: Default::default(), new_table: false };
        let pool = names.into_iter().take(100_000).find(|&n| {
            ue.names = n;
            ue.name_cache.lock().unwrap().clear();
            ue.fname(0).as_deref() == Some("None") && ue.fname(3).as_deref() == Some("ByteProperty")
        });
        ue.names = match pool {
            Some(n) => n,
            // UE 4.22 and older: the name array (EName order: None, ByteProperty, IntProperty...).
            None => {
                ue.old = true;
                super::scan::find_name_arrays(&ue.p, base).into_iter().find(|&n| {
                    ue.names = n;
                    ue.name_cache.lock().unwrap().clear();
                    ue.fname(0).as_deref() == Some("None") && ue.fname(1).as_deref() == Some("ByteProperty")
                }).ok_or("couldn't find the name table")?
            }
        };
        ue.name_cache.lock().unwrap().clear();
        // The real object table's first object is the CoreUObject package (tried in both layouts).
        let found = objs.into_iter().flat_map(|o| [(o, false), (o, true)]).find(|&(o, new)| {
            (ue.objects, ue.new_table) = (o, new);
            ue.object(0).and_then(|x| ue.name_of(x)).as_deref() == Some("/Script/CoreUObject")
        });
        (ue.objects, ue.new_table) = found.ok_or("couldn't find the object table")?;
        Ok(ue)
    }

    /// Text of an FName comparison index (UE5 FNamePool).
    pub fn fname(&self, index: u32) -> Option<String> {
        if let Some(s) = self.name_cache.lock().unwrap().get(&index) {
            return Some(s.clone());
        }
        if self.old {
            return self.old_fname(index);
        }
        let block = self.p.ptr(self.names + 0x10 + (index as u64 >> 16) * 8)?;
        let entry = block + (index as u64 & 0xFFFF) * 2;
        let header: u16 = self.p.read(entry)?;
        let (wide, len) = (header & 1 == 1, (header >> 6) as usize);
        if len == 0 || len > 1024 {
            return None;
        }
        let s = if wide {
            let mut buf = vec![0u8; len * 2];
            self.p.read_into(entry + 2, &mut buf).then_some(())?;
            String::from_utf16_lossy(&buf.chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>())
        } else {
            let mut buf = vec![0u8; len];
            self.p.read_into(entry + 2, &mut buf).then_some(())?;
            String::from_utf8_lossy(&buf).into_owned()
        };
        self.name_cache.lock().unwrap().insert(index, s.clone());
        Some(s)
    }

    /// UE 4.22 and older: chunks of FNameEntry pointers; an entry is its index (bit 0: wide), a
    /// hash link (packed, at +4), then the text at +0xC, ending in a zero.
    fn old_fname(&self, index: u32) -> Option<String> {
        let chunk = self.p.ptr(self.names + (index as u64 / OLD_NAME_CHUNK) * 8)?;
        let entry = self.p.ptr(chunk + (index as u64 % OLD_NAME_CHUNK) * 8)?;
        let wide = self.p.read::<i32>(entry)? & 1 == 1;
        let mut buf = [0u8; 512];
        self.p.read_into(entry + 0xC, &mut buf).then_some(())?;
        let s = if wide {
            let units: Vec<u16> = buf.chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&u| u != 0).collect();
            String::from_utf16_lossy(&units)
        } else {
            String::from_utf8_lossy(&buf[..buf.iter().position(|&b| b == 0)?]).into_owned()
        };
        self.name_cache.lock().unwrap().insert(index, s.clone());
        Some(s)
    }

    /// Name of an FName stored at `addr` (comparison index + number suffix).
    pub fn name_at(&self, addr: u64) -> Option<String> {
        let index: u32 = self.p.read(addr)?;
        let number: u32 = self.p.read(addr + 4)?;
        let base = self.fname(index)?;
        Some(if number > 0 { format!("{base}_{}", number - 1) } else { base })
    }

    pub fn count(&self) -> u32 {
        let at = if self.new_table { 0x10 + 0x08 } else { 0x10 + 0x14 };
        self.p.read::<i32>(self.objects + at).unwrap_or(0).max(0) as u32
    }

    /// Address of the object at slot `i`, if that slot is in use.
    pub fn object(&self, i: u32) -> Option<u64> {
        let chunks = self.p.ptr(self.objects + 0x10)?;
        let chunk = self.p.ptr(chunks + (i as u64 / CHUNK) * 8)?;
        self.p.ptr(chunk + (i as u64 % CHUNK) * ITEM_SIZE + self.item_obj())
    }

    /// Where the object pointer sits in an FUObjectItem.
    fn item_obj(&self) -> u64 {
        if self.new_table { 8 } else { 0 }
    }

    pub fn name_of(&self, obj: u64) -> Option<String> {
        self.name_at(obj + OBJ_NAME)
    }

    pub fn class_of(&self, obj: u64) -> Option<u64> {
        self.p.ptr(obj + OBJ_CLASS)
    }

    pub fn outer_of(&self, obj: u64) -> Option<u64> {
        self.p.ptr(obj + OBJ_OUTER)
    }

    /// Every live object address, read a whole chunk (64k slots) at a time.
    pub fn all_objects(&self) -> Vec<u64> {
        let (count, Some(chunks)) = (self.count() as u64, self.p.ptr(self.objects + 0x10)) else { return vec![] };
        let mut out = Vec::with_capacity(count as usize);
        for c in 0..count.div_ceil(CHUNK) {
            let Some(chunk) = self.p.ptr(chunks + c * 8) else { continue };
            let n = CHUNK.min(count - c * CHUNK);
            let mut buf = vec![0u8; (n * ITEM_SIZE) as usize];
            if !self.p.read_into(chunk, &mut buf) {
                continue;
            }
            let at = self.item_obj() as usize;
            out.extend(buf.chunks(ITEM_SIZE as usize).map(|it| u64::from_le_bytes(it[at..at + 8].try_into().unwrap())).filter(|&o| o != 0));
        }
        out
    }

    /// Class object named `name` (a UClass or BlueprintGeneratedClass).
    pub fn find_class(&self, name: &str) -> Option<u64> {
        self.all_objects().into_iter().find(|&o| {
            self.name_of(o).as_deref() == Some(name)
                && self.class_of(o).and_then(|c| self.name_of(c)).is_some_and(|c| c.ends_with("Class") || c == "ScriptStruct")
        })
    }

    /// UStruct's layout for this game, from a class whose parent is known: Actor's is Object.
    fn shift(&self) -> u64 {
        *self.struct_shift.get_or_init(|| {
            let Some(actor) = self.find_class("Actor") else { return 0 };
            let parent = |off: u64| self.p.ptr(actor + off).and_then(|s| self.name_of(s));
            if parent(STRUCT_SUPER).as_deref() != Some("Object") && parent(STRUCT_SUPER - 0x10).as_deref() == Some("Object") { 0x10 } else { 0 }
        })
    }

    pub fn super_of(&self, cls: u64) -> Option<u64> {
        self.p.ptr(cls + STRUCT_SUPER - self.shift())
    }

    /// The property layout, from a property: in 4.25 to 5.2 the word after the owner pointer is the
    /// owner's "is an object" flag (1, in its low byte: the padding after it can hold anything); in
    /// 5.3+ it is the next property (a pointer, whose low bits are 0, or 0 with a readable name right
    /// after).
    fn layout(&self, field: u64) -> FieldLayout {
        *self.layout.get_or_init(|| match self.p.read::<u64>(field + 0x18) {
            Some(v) if v & 0xFF == 1 => LAYOUT_4_25,
            Some(0) if self.name_at(field + 0x20).is_none_or(|n| n.is_empty() || n == "None") => LAYOUT_4_25,
            _ => LAYOUT_5_3,
        })
    }

    /// Every property on `cls` and its parents, nearest class first.
    pub fn props(&self, cls: u64) -> Vec<Prop> {
        if self.old {
            return self.old_props(cls);
        }
        let mut out = Vec::new();
        let mut cur = Some(cls);
        // Hard limits so a wrong layout guess can't loop forever.
        let mut depth = 0;
        while let Some(c) = cur.filter(|_| depth < 32) {
            depth += 1;
            let mut f = self.p.ptr(c + STRUCT_CHILD_PROPS - self.shift());
            let mut n = 0;
            while let Some(field) = f.filter(|_| n < 2000) {
                n += 1;
                let FieldLayout(next, name, offset, bool_byte) = self.layout(field);
                let kind = self.p.ptr(field + FIELD_CLASS).and_then(|fc| self.name_at(fc)).unwrap_or_default();
                out.push(Prop {
                    name: self.name_at(field + name).unwrap_or_default(),
                    kind,
                    offset: self.p.read::<i32>(field + offset).unwrap_or(-1),
                    bool_byte: self.p.read::<u8>(field + bool_byte).unwrap_or(0),
                    bool_mask: self.p.read::<u8>(field + bool_byte + 2).unwrap_or(0),
                    owner: self.name_of(c).unwrap_or_default(),
                });
                f = self.p.ptr(field + next);
            }
            cur = self.super_of(c);
        }
        out
    }

    /// UE 4.22 and older: properties are UProperty objects in the struct's Children list, with the
    /// functions (skipped). Their kind is their class's name, e.g. "FloatProperty".
    fn old_props(&self, cls: u64) -> Vec<Prop> {
        let mut out = Vec::new();
        let mut cur = Some(cls);
        let mut depth = 0;
        while let Some(c) = cur.filter(|_| depth < 32) {
            depth += 1;
            let mut f = self.p.ptr(c + OLD_CHILDREN - self.shift());
            let mut n = 0;
            while let Some(field) = f.filter(|_| n < 2000) {
                n += 1;
                let kind = self.class_of(field).and_then(|k| self.name_of(k)).unwrap_or_default();
                if kind.ends_with("Property") {
                    out.push(Prop {
                        name: self.name_of(field).unwrap_or_default(),
                        kind,
                        offset: self.p.read::<i32>(field + OLD_OFFSET).unwrap_or(-1),
                        bool_byte: self.p.read::<u8>(field + OLD_BOOL_BYTE).unwrap_or(0),
                        bool_mask: self.p.read::<u8>(field + OLD_BOOL_BYTE + 1).unwrap_or(0),
                        owner: self.name_of(c).unwrap_or_default(),
                    });
                }
                f = self.p.ptr(field + OLD_NEXT);
            }
            cur = self.super_of(c);
        }
        out
    }

    pub fn prop(&self, cls: u64, name: &str) -> Option<Prop> {
        self.props(cls).into_iter().find(|p| p.name == name && p.offset >= 0)
    }

    /// All live objects whose class name passes `want`, in one scan (skips class default objects).
    pub fn find_by_classes(&self, want: impl Fn(&str) -> bool) -> Vec<u64> {
        let mut is_match: HashMap<u64, bool> = HashMap::new();
        self.all_objects().into_iter().filter(|&obj| {
            let Some(cls) = self.class_of(obj) else { return false };
            *is_match.entry(cls).or_insert_with(|| self.name_of(cls).is_some_and(|n| want(&n)))
                && !self.name_of(obj).is_some_and(|n| n.starts_with("Default__"))
        }).collect()
    }

    /// The class default object (`Default__<Class>`) for a class pointer.
    pub fn default_object(&self, cls: u64) -> Option<u64> {
        let name = format!("Default__{}", self.name_of(cls)?);
        self.all_objects().into_iter().find(|&o| self.class_of(o) == Some(cls) && self.name_of(o).as_deref() == Some(name.as_str()))
    }

    /// All live objects whose class is exactly `class_name`, skipping class default objects.
    pub fn find_by_class(&self, class_name: &str) -> Vec<u64> {
        // Many objects share a class, so name each class pointer only once.
        let mut is_match: HashMap<u64, bool> = HashMap::new();
        let mut out = Vec::new();
        for obj in self.all_objects() {
            let Some(cls) = self.class_of(obj) else { continue };
            let hit = *is_match.entry(cls).or_insert_with(|| self.name_of(cls).as_deref() == Some(class_name));
            if hit && !self.name_of(obj).is_some_and(|n| n.starts_with("Default__")) {
                out.push(obj);
            }
        }
        out
    }
}
