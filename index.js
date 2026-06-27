require("dotenv").config();
const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const cors = require("cors");
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const path = require("path");

// Connect to database
const dbPath = path.join(__dirname, "habit.db");
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error(err.message);
  } else {
    console.log("Database connected ✅");
  }
});

// Create Users Table
db.run(`
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT,
    age INTEGER,
    gender TEXT,
    password TEXT
)
`);

// Add avatar and bio columns if they don't exist (ignore errors if they do)
db.run("ALTER TABLE users ADD COLUMN avatar TEXT", () => { });
db.run("ALTER TABLE users ADD COLUMN bio TEXT", () => { });


// Create Habits Table
db.run(`
CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT,
    streak INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
)
`, (err) => {
  if (!err) {
    // Seed default habits if empty
    db.get("SELECT COUNT(*) as count FROM habits", (err, row) => {
      if (row && row.count === 0) {
        console.log("Seeding default habits...");
        const defaults = [
          "📚 Fixed Study Time", "🧠 Active Learning", "⏱️ Pomodoro Technique",
          "📝 Daily Revision", "😴 Proper Sleep", "💧 Stay Hydrated",
          "🏃 Daily Physical Activity", "📱 Limit Social Media",
          "🎯 Set Daily Goals", "🧘 Mental Wellness"
        ];
        const stmt = db.prepare("INSERT INTO habits (name) VALUES (?)");
        defaults.forEach(habit => stmt.run(habit));
        stmt.finalize();
      }
    });
  }
});

// Create Rewards Table
db.run(`
CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    points INTEGER DEFAULT 0,
    badge TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id)
)
`);

console.log("✅ Tables created and checked successfully");

// DO NOT call db.close() here, the server needs the database connection to remain open!

// Test route
app.get("/", (req, res) => {
  res.send("Server working 🚀");
});

// Add habit
app.post("/add", (req, res) => {
  const { name, userId } = req.body;

  db.run("INSERT INTO habits (name, user_id) VALUES (?, ?)", [name, userId || null], function (err) {
    if (err) {
      res.send(err);
    } else {
      res.send("Habit added ✅");
    }
  });
});

// Get habits
app.get("/habits", (req, res) => {
  const userId = req.query.userId;
  const sql = userId ? "SELECT * FROM habits WHERE user_id = ?" : "SELECT * FROM habits WHERE user_id IS NULL";
  const params = userId ? [userId] : [];

  db.all(sql, params, (err, rows) => {
    if (err) {
      res.send(err);
    } else {
      res.json(rows);
    }
  });
});

// Delete habit
app.post("/delete", (req, res) => {
  const { name, userId } = req.body;
  // Match loosely by name
  db.run("DELETE FROM habits WHERE name LIKE ? AND (user_id = ? OR user_id IS NULL)", [`%${name}%`, userId || null], function (err) {
    if (err) {
      res.send(err);
    } else {
      res.send("Habit deleted ✅");
    }
  });
});

// Update habit status (toggle Done/Pending) — called by toggleHabitStatus in script.js
app.put("/habits/:id", (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  // Also add status column if it doesn't exist
  db.run("ALTER TABLE habits ADD COLUMN status TEXT DEFAULT 'Pending'", () => {});

  db.run("UPDATE habits SET status = ? WHERE id = ?", [status, id], function (err) {
    if (err) {
      return res.status(500).json({ message: "Error updating habit status ❌" });
    }
    res.json({ message: "Habit status updated ✅" });
  });
});

app.post("/signup", (req, res) => {
  const { name, email, phone, age, gender, password } = req.body;

  // Insert into database
  const sql = `
        INSERT INTO users (name, email, phone, age, gender, password)
        VALUES (?, ?, ?, ?, ?, ?)
    `;

  db.run(sql, [name, email, phone, age, gender, password], function (err) {
    if (err) {
      console.log(err);
      // Check for duplicate email
      if (err.message && err.message.includes("UNIQUE constraint failed")) {
        return res.status(400).json({ message: "An account with this email already exists! ❌" });
      }
      return res.status(500).json({ message: "Error saving user" });
    }

    // Return the full user object so the frontend can store userId
    const newUserId = this.lastID;
    db.get("SELECT * FROM users WHERE id = ?", [newUserId], (err2, newUser) => {
      if (err2 || !newUser) {
        return res.json({ message: "User registered successfully ✅", user: { id: newUserId, name, email } });
      }
      res.json({ message: "User registered successfully ✅", user: newUser });
    });
  });
});

console.log("Login API loaded ✅");   // 👈 ADD HERE

app.post("/login", (req, res) => {
  const { email, password } = req.body;

  const sql = `SELECT * FROM users WHERE email = ? AND password = ?`;

  db.get(sql, [email, password], (err, user) => {
    if (err) {
      return res.status(500).json({ message: "Server error" });
    }

    if (!user) {
      return res.status(401).json({ message: "Invalid email or password ❌" });
    }

    res.json({ message: "Login successful ✅", user });
  });
});

app.post("/updateProfile", (req, res) => {
  const { userId, name, bio, avatar } = req.body;

  if (!userId) {
    return res.status(400).json({ message: "User ID is required ❌" });
  }

  const sql = `UPDATE users SET name = ?, bio = ?, avatar = ? WHERE id = ?`;

  db.run(sql, [name, bio, avatar, userId], function (err) {
    if (err) {
      console.log(err);
      return res.status(500).json({ message: "Error updating profile ❌" });
    }
    res.json({ message: "Profile updated successfully ✅" });
  });
});


// Start server
app.listen(5000, () => {
  console.log("Server running on port 5000 🚀");
});