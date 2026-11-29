import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as XLSX from "xlsx";

const DB_PATH = resolve("data/inventory.db");
const XLSX_PATH = resolve("docs/DATA_SISWA.xlsx");
const SQL_OUT_PATH = resolve("data/sql/import-students.sql");

const args = new Set(process.argv.slice(2));
const isDryRun = args.has("--dry-run");
const writeSql = args.has("--sql");

const ACADEMIC_YEAR = "2026/2027";
const now = new Date().toISOString();
const nowEpoch = Math.floor(Date.now() / 1000);

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

function parseSchoolId(rawSchool: string): { id: string; name: string; code: string; num: string } | null {
  const m = rawSchool.trim().match(/^AL\s+WILDAN\s+(\d+)$/i);
  if (!m) return null;
  const num = m[1];
  return {
    id: `school-alw-${num}`,
    name: `Al Wildan ${num} (Islamic School)`,
    code: `ALW-${num}`,
    num,
  };
}

function mapIntakeType(raw: string): "baru" | "kenaikan" {
  return raw.trim().toUpperCase() === "KENAIKAN" ? "kenaikan" : "baru";
}

function escSql(val: string | null): string {
  if (val === null) return "NULL";
  return `'${val.replace(/'/g, "''")}'`;
}

function deterministicId(prefix: string, key: string): string {
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 12);
  return `${prefix}-${hash}`;
}

const wb = XLSX.readFile(XLSX_PATH);
const sheet = wb.Sheets[wb.SheetNames[0]];
const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { range: 1, defval: "" });

const db = new Database(DB_PATH);

const existingSchools = new Set(
  (db.query("SELECT id FROM schools").all() as { id: string }[]).map((r) => r.id),
);

const existingBranchAdminSchools = new Set(
  (db.query("SELECT school_id FROM users WHERE role = 'branch_admin' AND school_id IS NOT NULL").all() as { school_id: string }[]).map(
    (r) => r.school_id,
  ),
);

const existingStudents = new Set(
  (db.query("SELECT school_id, name FROM students").all() as { school_id: string; name: string }[]).map(
    (r) => `${r.school_id}::${normalizeName(r.name)}`,
  ),
);

const newSchools = new Map<string, { id: string; name: string; code: string; num: string }>();
const newBranchAdmins: { id: string; name: string; email: string; schoolId: string }[] = [];
const seenAdminSchools = new Set<string>();

const toInsert: {
  id: string;
  schoolId: string;
  nis: string;
  name: string;
  gradeLevel: string;
  curriculumType: string;
  intakeType: "baru" | "kenaikan";
  academicYear: string;
}[] = [];

let skippedEmpty = 0;
let skippedDuplicateDb = 0;
let skippedDuplicateExcel = 0;
const seenInExcel = new Set<string>();
const schoolSeq = new Map<string, number>();

for (const row of rawRows) {
  const rawSchool = String(row["SEKOLAH"] ?? "").trim();
  const rawName = String(row["NAMA MURID (Huruf Besar/Kapital)"] ?? "").trim();
  const rawIntake = String(row["KATEGORI PEMBELIAN"] ?? "").trim();
  const rawGrade = String(row["KELAS (Tahun Ajaran Baru)"] ?? "").trim();
  const rawCurriculum = String(row["JURUSAN"] ?? "").trim();

  if (!rawSchool || !rawName || !rawGrade) {
    skippedEmpty++;
    continue;
  }

  const school = parseSchoolId(rawSchool);
  if (!school) {
    skippedEmpty++;
    continue;
  }

  if (!existingSchools.has(school.id) && !newSchools.has(school.id)) {
    newSchools.set(school.id, school);
  }

  if (!existingBranchAdminSchools.has(school.id) && !seenAdminSchools.has(school.id)) {
    seenAdminSchools.add(school.id);
    newBranchAdmins.push({
      id: `usr-admin-cabang${school.num}`,
      name: `Branch Admin Al Wildan ${school.num}`,
      email: `admin.cabang${school.num}@alwildan.sch.id`,
      schoolId: school.id,
    });
  }

  const normName = normalizeName(rawName);
  const dedupeKey = `${school.id}::${normName}`;

  if (existingStudents.has(dedupeKey)) {
    skippedDuplicateDb++;
    continue;
  }
  if (seenInExcel.has(dedupeKey)) {
    skippedDuplicateExcel++;
    continue;
  }
  seenInExcel.add(dedupeKey);

  const seq = (schoolSeq.get(school.id) ?? 0) + 1;
  schoolSeq.set(school.id, seq);

  const nis = `IMP-${school.num}-${String(seq).padStart(4, "0")}`;
  const id = deterministicId("stu-imp", dedupeKey);

  toInsert.push({
    id,
    schoolId: school.id,
    nis,
    name: rawName.replace(/\s+/g, " "),
    gradeLevel: rawGrade,
    curriculumType: rawCurriculum || "INTER",
    intakeType: mapIntakeType(rawIntake),
    academicYear: ACADEMIC_YEAR,
  });
}

console.log("=== RINGKASAN IMPORT DATA_SISWA.xlsx ===");
console.log(`Total baris dibaca       : ${rawRows.length}`);
console.log(`Baris kosong/tidak valid : ${skippedEmpty}`);
console.log(`Duplikat di DB eksisting : ${skippedDuplicateDb}`);
console.log(`Duplikat internal Excel  : ${skippedDuplicateExcel}`);
console.log(`Sekolah baru dibuat      : ${newSchools.size}`);
console.log(`Akun branch_admin baru   : ${newBranchAdmins.length}`);
console.log(`Siswa baru akan di-insert: ${toInsert.length}`);

if (writeSql) {
  mkdirSync(dirname(SQL_OUT_PATH), { recursive: true });
  const lines: string[] = [];
  for (const s of newSchools.values()) {
    lines.push(
      `INSERT OR IGNORE INTO schools (id, name, code, type, created_at, updated_at) VALUES (${escSql(s.id)}, ${escSql(s.name)}, ${escSql(s.code)}, 'branch', ${escSql(now)}, ${escSql(now)});`,
    );
  }
  for (let i = 0; i < newBranchAdmins.length; i += 10) {
    const chunk = newBranchAdmins.slice(i, i + 10);
    const values = chunk
      .map(
        (u) =>
          `(${escSql(u.id)}, ${escSql(u.name)}, ${escSql(u.email)}, 1, NULL, 'branch_admin', ${escSql(u.schoolId)}, ${nowEpoch}, ${nowEpoch})`,
      )
      .join(",\n  ");
    lines.push(
      `INSERT OR IGNORE INTO users (id, name, email, email_verified, image, role, school_id, created_at, updated_at) VALUES\n  ${values};`,
    );
  }
  // D1 wide-table rule: max 5 rows per INSERT for students
  for (let i = 0; i < toInsert.length; i += 5) {
    const chunk = toInsert.slice(i, i + 5);
    const values = chunk
      .map(
        (r) =>
          `(${escSql(r.id)}, ${escSql(r.schoolId)}, ${escSql(r.nis)}, ${escSql(r.name)}, NULL, ${escSql(r.gradeLevel)}, NULL, ${escSql(r.curriculumType)}, NULL, ${escSql(r.intakeType)}, ${escSql(r.academicYear)}, NULL, NULL, NULL, 'active', 0, 0, NULL, 0, NULL, ${escSql(now)}, ${escSql(now)})`,
      )
      .join(",\n  ");
    lines.push(
      `INSERT OR IGNORE INTO students (id, school_id, nis, name, gender, grade_level, rombel, curriculum_type, stream, intake_type, academic_year, parent_name, parent_email, parent_phone, status, is_scholarship, has_taken_package, package_received_at, has_taken_uniform, uniform_received_at, created_at, updated_at) VALUES\n  ${values};`,
    );
  }
  writeFileSync(SQL_OUT_PATH, lines.join("\n\n") + "\n", "utf8");
  console.log(`File SQL aman-D1 ditulis : ${SQL_OUT_PATH}`);
}

if (!isDryRun) {
  const insertSchool = db.prepare(
    "INSERT OR IGNORE INTO schools (id, name, code, type, created_at, updated_at) VALUES (?, ?, ?, 'branch', ?, ?)",
  );
  const insertUser = db.prepare(
    "INSERT OR IGNORE INTO users (id, name, email, email_verified, image, role, school_id, created_at, updated_at) VALUES (?, ?, ?, 1, NULL, 'branch_admin', ?, ?, ?)",
  );
  const insertStudent = db.prepare(
    `INSERT OR IGNORE INTO students (
      id, school_id, nis, name, gender, grade_level, rombel, curriculum_type, stream,
      intake_type, academic_year, parent_name, parent_email, parent_phone, status,
      is_scholarship, has_taken_package, package_received_at, has_taken_uniform,
      uniform_received_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, NULL, ?, NULL, ?, NULL, ?, ?, NULL, NULL, NULL, 'active', 0, 0, NULL, 0, NULL, ?, ?)`,
  );

  const tx = db.transaction(() => {
    for (const s of newSchools.values()) {
      insertSchool.run(s.id, s.name, s.code, now, now);
    }
    for (const u of newBranchAdmins) {
      insertUser.run(u.id, u.name, u.email, u.schoolId, nowEpoch, nowEpoch);
    }
    for (const r of toInsert) {
      insertStudent.run(
        r.id,
        r.schoolId,
        r.nis,
        r.name,
        r.gradeLevel,
        r.curriculumType,
        r.intakeType,
        r.academicYear,
        now,
        now,
      );
    }
  });
  tx();
  console.log("Eksekusi ke DB lokal SELESAI.");
} else {
  console.log("Mode --dry-run: tidak ada perubahan ke DB lokal.");
}
