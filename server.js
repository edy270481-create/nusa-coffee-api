const app = require("./app");

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server Backend Nusa Coffee berjalan di port ${PORT}`);
    console.log("Sistem keamanan: JWT Auth Asli, RBAC, Helmet, Rate Limit, & Hashing Aktif!");
});