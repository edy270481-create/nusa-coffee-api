require("dotenv").config();
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { body, validationResult } = require("express-validator");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken"); 

const app = express();
app.set('trust proxy', 1);

app.use(helmet()); 
app.use(cors({ origin: "*" }));
app.use(express.json()); 

const connectionString = process.env.DATABASE_URL;

console.log("DATABASE_URL set?", Boolean(process.env.DATABASE_URL));
console.log("DATABASE_URL host?", process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : "N/A");

const pool = new Pool({
  connectionString: connectionString,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 10000,
});

pool.on("error", (err) => {
  console.error("PG pool error (idle client):", err.message);
});

const JWT_SECRET = process.env.JWT_SECRET;

const limiterGlobal = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100, 
    message: { pesan: "Terlalu banyak request. Silakan coba lagi nanti." },
    keyGenerator: (req, res) => {
        return req.headers['x-real-ip'] || req.ip;
    }
});
app.use(limiterGlobal);

const limiterLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { pesan: "Terlalu banyak percobaan login. Coba lagi setelah 15 menit." },
    keyGenerator: (req, res) => {
        return req.headers['x-real-ip'] || req.ip;
    }
});

function cekToken(req, res, next) {
    const authHeader = req.header("Authorization");
 
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ pesan: "Akses ditolak! Token tidak ditemukan atau format salah." });
    }

    const token = authHeader.split(" ")[1]; 

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded; 
        next(); 
    } catch (error) {
        return res.status(401).json({ pesan: "Token tidak valid atau sudah kadaluarsa." });
    }
}

function cekRole(roleYangDiizinkan) {
    return function(req, res, next) {
        const userRole = req.user ? req.user.role : null;

        if (userRole !== roleYangDiizinkan) {
            return res.status(403).json({ 
                pesan: `Akses ditolak! Fitur ini hanya untuk ${roleYangDiizinkan}.` 
            });
        }
        next();
    };
}

app.post("/register", 
    body("nama").trim().notEmpty().withMessage("Nama wajib diisi"),
    body("email").isEmail().withMessage("Format email tidak valid"),
    body("password").isLength({ min: 6 }).withMessage("Password minimal 6 karakter"),
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ pesan: "Data tidak valid", errors: errors.array() });
        }

        const { nama, email, password } = req.body;

        try {
            const cekUser = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
            if (cekUser.rows.length > 0) {
                return res.status(400).json({ pesan: "Email sudah terdaftar." });
            }

            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(password, salt);
            const hasil = await pool.query(
                "INSERT INTO users (nama, email, password, role) VALUES ($1, $2, $3, $4) RETURNING id, nama, email, role",
                [nama, email, hashedPassword, "user"] 
            );

            console.log(`[LOG] User baru terdaftar: ${email}`);
            res.status(201).json({ 
                pesan: "Registrasi berhasil", 
                data: hasil.rows[0] 
            });
        } catch (error) {
            console.error("Error Register:", error);
            res.status(500).json({ pesan: "Gagal melakukan registrasi" });
        }
    }
);

app.post("/login", 
    limiterLogin, 
    body("email").isEmail().withMessage("Format email tidak valid"),
    body("password").notEmpty().withMessage("Password wajib diisi"),
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ pesan: "Data tidak valid", errors: errors.array() });
        }

        const { email, password } = req.body;

        try {
            const hasil = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
            
            if (hasil.rows.length === 0) {
                return res.status(401).json({ pesan: "Email atau password salah." });
            }

            const user = hasil.rows[0];

            const passwordCocok = await bcrypt.compare(password, user.password);
            if (!passwordCocok) {
                return res.status(401).json({ pesan: "Email atau password salah." });
            }

            const token = jwt.sign(
                { id: user.id, nama: user.nama, role: user.role },
                JWT_SECRET,
                { expiresIn: "1h" }
            );

            console.log(`[LOG] User berhasil login: ${email} (Role: ${user.role})`);
            res.status(200).json({             
                pesan: "Login berhasil", 
                token: token 
            });
        } catch (error) {
            console.error("Error Login:", error);
            res.status(500).json({ pesan: "Gagal melakukan login" });
        }
    }
);

const validasiProduk = [
    body("nama")
        .trim()
        .notEmpty().withMessage("Nama produk tidak boleh kosong")
        .isString().withMessage("Nama harus berupa teks"),
    body("harga")
        .isNumeric().withMessage("Harga harus berupa angka")
        .custom(value => value > 0).withMessage("Harga harus lebih dari 0"),
    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ pesan: "Data tidak valid", errors: errors.array() });
        }
        next();
    }
];

app.get("/produk", async (req, res) => {
    try {
        const hasil = await pool.query("SELECT * FROM produk ORDER BY id ASC");
        res.status(200).json(hasil.rows);
    } catch (error) {
        console.error("Error GET:", error);
        res.status(500).json({ pesan: "Gagal mengambil produk" });
    }
});

app.post("/produk", cekToken, cekRole("admin"), validasiProduk, async (req, res) => {
    try {
        const { nama, harga } = req.body; 
        const hasil = await pool.query(
            "INSERT INTO produk (nama, harga) VALUES ($1, $2) RETURNING *",
            [nama, Number(harga)]
        );
        console.log(`[LOG] Admin ${req.user.nama} menambahkan produk: ${nama}`);
        res.status(201).json({ pesan: "Produk berhasil ditambahkan", data: hasil.rows[0] });
    } catch (error) {
        console.error("Error POST:", error);
        res.status(500).json({ pesan: "Gagal menambahkan produk" });
    }
});

app.put("/produk/:id", cekToken, cekRole("admin"), validasiProduk, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { nama, harga } = req.body;
        console.log(`[LOG] Admin ${req.user.nama} mengupdate produk ID: ${id}`);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ pesan: "ID tidak valid" });
        }

        const hasil = await pool.query(
            "UPDATE produk SET nama = $1, harga = $2 WHERE id = $3 RETURNING *",
            [nama, Number(harga), id]
        );

        if (hasil.rowCount === 0) {
            return res.status(404).json({ pesan: "Produk tidak ditemukan" });
        }

        res.json({ pesan: "Produk berhasil diupdate", data: hasil.rows[0] });
    } catch (error) {
        console.error("Error PUT:", error);
        res.status(500).json({ pesan: "Gagal memperbarui produk" });
    }
});

app.delete("/produk/:id", cekToken, cekRole("admin"), async (req, res) => {
    try {
        const id = Number(req.params.id);
        console.log(`[LOG] Admin ${req.user.nama} menghapus produk ID: ${id}`);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ pesan: "ID tidak valid" });
        }

        const hasil = await pool.query(
            "DELETE FROM produk WHERE id = $1 RETURNING *",
            [id]
        );

        if (hasil.rowCount === 0) {
            return res.status(404).json({ pesan: "Produk tidak ditemukan" });
        }

        res.json({ pesan: "Produk berhasil dihapus", produk: hasil.rows[0] });
    } catch (error) {
        console.error("Error DELETE:", error);
        res.status(500).json({ pesan: "Gagal menghapus produk" });
    }
});

app.post("/checkout", cekToken, async (req, res) => {
    const { produk_id, jumlah } = req.body;
    const user_id = req.user.id;

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const produk = await client.query("SELECT * FROM produk WHERE id = $1", [produk_id]);
        if (produk.rows.length === 0) throw new Error("Produk tidak ditemukan");

        const harga = produk.rows[0].harga;
        const total_harga = harga * jumlah;

        await client.query(
            "INSERT INTO pesanan (user_id, produk_id, jumlah, total_harga) VALUES ($1, $2, $3, $4)",
            [user_id, produk_id, jumlah, total_harga]
        );
        await client.query("COMMIT");
        res.status(201).json({ pesan: "Pesanan berhasil dibuat", total: total_harga });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Error Checkout:", error);
        res.status(500).json({ pesan: "Gagal membuat pesanan" });
    } finally {
        client.release();
    }
});

app.use((err, req, res, next) => {
    console.error("Error tidak terduga:", err);
    res.status(500).json({ pesan: "Terjadi kesalahan pada server." });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server Backend Nusa Coffee berjalan di port ${PORT}`);
    console.log("Sistem keamanan: JWT Auth Asli, RBAC, Helmet, Rate Limit, & Hashing Aktif!");
});
