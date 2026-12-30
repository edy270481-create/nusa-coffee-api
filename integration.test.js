const request = require("supertest");
const app = require("./app");

jest.setTimeout(15000);

describe("Integration Testing: Endpoint /produk, /login & /register", () => {
    test("GET /produk mengembalikan data produk", async () => {
        const res = await request(app).get("/produk");
        expect(res.statusCode).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    test("POST /login gagal jika password salah (401)", async () => {
        const res = await request(app).post("/login").send({
            email: "tidakada@test.com",
            password: "passwordsalah"
        });
        expect(res.statusCode).toBe(401);
    });

    test("POST /register gagal jika password kurang dari 6 karakter (400)", async () => {
        const res = await request(app).post("/register").send({
            nama: "Tester Pendek",
            email: `pendek${Date.now()}@test.com`,
            password: "123"
        });
        expect(res.statusCode).toBe(400);
    });
});