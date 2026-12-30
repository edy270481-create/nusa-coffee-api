const request = require("supertest");
const app = require("./app");

jest.setTimeout(15000);

describe("E2E Testing: Alur Lengkap", () => {
    let token;
    const email = `e2e${Date.now()}@test.com`;

    test("1. Register user baru", async () => {
        const res = await request(app).post("/register").send({
            nama: "E2E Tester",
            email: email,
            password: "rahasia123"
        });
        expect(res.statusCode).toBe(201);
    });

    test("2. Login user", async () => {
        const res = await request(app).post("/login").send({
            email: email,
            password: "rahasia123"
        });
        expect(res.statusCode).toBe(200);
        expect(res.body.token).toBeDefined();
        token = res.body.token;
    });

    test("3. Ambil produk", async () => {
        const res = await request(app).get("/produk");
        expect(res.statusCode).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    test("4. User biasa tidak boleh tambah produk (403)", async () => {
        const res = await request(app)
            .post("/produk")
            .set("Authorization", `Bearer ${token}`)
            .send({
                nama: "Kopi Arabika",
                harga: 25000
            });
        expect(res.statusCode).toBe(403);
    });

    test("5. Akses POST /checkout tanpa token ditolak (401)", async () => {
        const res = await request(app).post("/checkout").send({
            produk_id: 1,
            jumlah: 1
        });
        expect(res.statusCode).toBe(401);
    });

    test("6. Checkout pesanan berhasil dengan token (201)", async () => {
        const daftarProduk = await request(app).get("/produk");
        expect(daftarProduk.statusCode).toBe(200);
        expect(daftarProduk.body.length).toBeGreaterThan(0);

        const produkPertama = daftarProduk.body[0];
        const jumlah = 2;
        const ekspektasiTotal = Number(produkPertama.harga) * jumlah;

        const res = await request(app)
            .post("/checkout")
            .set("Authorization", `Bearer ${token}`)
            .send({
                produk_id: produkPertama.id,
                jumlah: jumlah
            });

        expect(res.statusCode).toBe(201);
        expect(res.body.total).toBe(ekspektasiTotal);
    });
});