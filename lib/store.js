const fs = require("fs/promises");
const path = require("path");

const DB_PATH = path.join(__dirname, "..", "data", "db.json");
const EMPTY_DB = { users: [], plans: [] };

let writeQueue = Promise.resolve();

function todayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function ensureDbFile() {
  const dataDir = path.dirname(DB_PATH);
  await fs.mkdir(dataDir, { recursive: true });

  try {
    await fs.access(DB_PATH);
  } catch {
    await fs.writeFile(DB_PATH, `${JSON.stringify(EMPTY_DB, null, 2)}\n`, "utf8");
  }
}

async function readDb() {
  await ensureDbFile();
  const raw = await fs.readFile(DB_PATH, "utf8");

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return structuredClone(EMPTY_DB);
    }
    if (!Array.isArray(parsed.users)) parsed.users = [];
    if (!Array.isArray(parsed.plans)) parsed.plans = [];
    return parsed;
  } catch {
    return structuredClone(EMPTY_DB);
  }
}

async function writeDb(db) {
  await fs.writeFile(DB_PATH, `${JSON.stringify(db, null, 2)}\n`, "utf8");
}

function withWriteLock(task) {
  writeQueue = writeQueue.then(task, task);
  return writeQueue;
}

function normalizeUsername(username) {
  return String(username || "").trim().toLowerCase();
}

function generateId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function initializeStore() {
  await ensureDbFile();
}

async function findUserByUsername(username) {
  const normalized = normalizeUsername(username);
  if (!normalized) return null;

  const db = await readDb();
  return db.users.find((user) => user.username === normalized) || null;
}

async function createUser(username, passwordHash) {
  const normalized = normalizeUsername(username);

  return withWriteLock(async () => {
    const db = await readDb();
    const existing = db.users.find((user) => user.username === normalized);
    if (existing) {
      return null;
    }

    const user = {
      id: generateId(),
      username: normalized,
      passwordHash
    };

    db.users.push(user);
    await writeDb(db);
    return user;
  });
}

async function addGoingPlan(userId, barId, date = todayKey()) {
  return withWriteLock(async () => {
    const db = await readDb();
    const alreadyGoing = db.plans.some(
      (plan) => plan.userId === userId && plan.barId === barId && plan.date === date
    );

    if (!alreadyGoing) {
      db.plans.push({ userId, barId, date });
      await writeDb(db);
    }
  });
}

async function removeGoingPlan(userId, barId, date = todayKey()) {
  return withWriteLock(async () => {
    const db = await readDb();
    const nextPlans = db.plans.filter(
      (plan) => !(plan.userId === userId && plan.barId === barId && plan.date === date)
    );

    if (nextPlans.length !== db.plans.length) {
      db.plans = nextPlans;
      await writeDb(db);
    }
  });
}

async function getGoingCounts(barIds, date = todayKey()) {
  const db = await readDb();
  const target = new Set(barIds);
  const counts = new Map();

  for (const id of barIds) {
    counts.set(id, 0);
  }

  for (const plan of db.plans) {
    if (plan.date !== date || !target.has(plan.barId)) continue;
    counts.set(plan.barId, (counts.get(plan.barId) || 0) + 1);
  }

  return counts;
}

async function getUserGoingSet(userId, barIds, date = todayKey()) {
  if (!userId) return new Set();

  const db = await readDb();
  const target = new Set(barIds);
  const going = new Set();

  for (const plan of db.plans) {
    if (plan.userId !== userId || plan.date !== date || !target.has(plan.barId)) continue;
    going.add(plan.barId);
  }

  return going;
}

async function cleanupOldPlans(date = todayKey()) {
  return withWriteLock(async () => {
    const db = await readDb();
    const currentPlans = db.plans.filter((plan) => plan.date >= date);
    if (currentPlans.length !== db.plans.length) {
      db.plans = currentPlans;
      await writeDb(db);
    }
  });
}

module.exports = {
  addGoingPlan,
  cleanupOldPlans,
  createUser,
  findUserByUsername,
  getGoingCounts,
  getUserGoingSet,
  initializeStore,
  removeGoingPlan,
  todayKey
};

