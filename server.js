require("dotenv").config();

const bcrypt = require("bcryptjs");
const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");
const session = require("express-session");
const {
  addGoingPlan,
  cleanupOldPlans,
  createUser,
  findUserByUsername,
  getGoingCounts,
  getUserGoingSet,
  initializeStore,
  removeGoingPlan,
  todayKey
} = require("./lib/store");
const { searchBars } = require("./lib/yelp");

const app = express();
const PORT = process.env.PORT || 3000;

const SESSION_SECRET = process.env.SESSION_SECRET || "change-this-secret";
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);
app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(
  session({
    name: "nightlife.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7
    }
  })
);

app.use(express.static(path.join(__dirname, "public")));

function sanitizeLocation(rawValue) {
  return String(rawValue || "").trim();
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({
      error: "Authentication required",
      lastSearch: req.session.lastSearch || null
    });
  }
  return next();
}

function toPublicUser(user) {
  return {
    id: user.id,
    username: user.username
  };
}

app.get("/api/auth/me", (req, res) => {
  if (!req.session.userId || !req.session.username) {
    return res.json({
      authenticated: false,
      user: null,
      lastSearch: req.session.lastSearch || null
    });
  }

  return res.json({
    authenticated: true,
    user: {
      id: req.session.userId,
      username: req.session.username
    },
    lastSearch: req.session.lastSearch || null
  });
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (!USERNAME_PATTERN.test(username)) {
      return res.status(400).json({
        error: "Username must be 3-20 characters and contain only letters, numbers, or underscores."
      });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const existing = await findUserByUsername(username);
    if (existing) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await createUser(username, passwordHash);

    if (!user) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    req.session.userId = user.id;
    req.session.username = user.username;

    return res.status(201).json({
      authenticated: true,
      user: toPublicUser(user),
      lastSearch: req.session.lastSearch || null
    });
  } catch (error) {
    console.error("Register error:", error);
    return res.status(500).json({ error: "Unexpected server error." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    const user = await findUserByUsername(username);
    if (!user) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    req.session.userId = user.id;
    req.session.username = user.username;

    return res.json({
      authenticated: true,
      user: toPublicUser(user),
      lastSearch: req.session.lastSearch || null
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ error: "Unexpected server error." });
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: "Could not log out." });
    }
    res.clearCookie("nightlife.sid");
    return res.json({ ok: true });
  });
});

app.get("/api/bars", async (req, res) => {
  try {
    const location = sanitizeLocation(req.query.location);
    if (!location) {
      return res.status(400).json({ error: "Location is required." });
    }

    req.session.lastSearch = location;
    await cleanupOldPlans();

    const bars = await searchBars(location);
    const date = todayKey();
    const barIds = bars.map((bar) => bar.id);
    const counts = await getGoingCounts(barIds, date);
    const userGoing = await getUserGoingSet(req.session.userId, barIds, date);

    const result = bars.map((bar) => ({
      ...bar,
      goingCount: counts.get(bar.id) || 0,
      userGoing: userGoing.has(bar.id)
    }));

    return res.json({
      location,
      date,
      poweredByYelp: Boolean(process.env.YELP_API_KEY),
      bars: result
    });
  } catch (error) {
    console.error("Search error:", error);
    return res.status(502).json({
      error: "Could not fetch bars for this location. Please try again."
    });
  }
});

app.post("/api/bars/:barId/going", requireAuth, async (req, res) => {
  try {
    const barId = String(req.params.barId || "").trim();
    const location = sanitizeLocation(req.body.location);

    if (!barId) {
      return res.status(400).json({ error: "Bar ID is required." });
    }

    if (location) {
      req.session.lastSearch = location;
    }

    const date = todayKey();
    await addGoingPlan(req.session.userId, barId, date);
    const counts = await getGoingCounts([barId], date);

    return res.json({
      barId,
      userGoing: true,
      goingCount: counts.get(barId) || 0
    });
  } catch (error) {
    console.error("Join bar error:", error);
    return res.status(500).json({ error: "Could not update attendance." });
  }
});

app.delete("/api/bars/:barId/going", requireAuth, async (req, res) => {
  try {
    const barId = String(req.params.barId || "").trim();
    const location = sanitizeLocation(req.body.location);

    if (!barId) {
      return res.status(400).json({ error: "Bar ID is required." });
    }

    if (location) {
      req.session.lastSearch = location;
    }

    const date = todayKey();
    await removeGoingPlan(req.session.userId, barId, date);
    const counts = await getGoingCounts([barId], date);

    return res.json({
      barId,
      userGoing: false,
      goingCount: counts.get(barId) || 0
    });
  } catch (error) {
    console.error("Leave bar error:", error);
    return res.status(500).json({ error: "Could not update attendance." });
  }
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    return next();
  }
  return res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((req, res) => {
  return res.status(404).json({ error: "Not found." });
});

async function start() {
  await initializeStore();
  await cleanupOldPlans();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error("Startup error:", error);
  process.exit(1);
});

