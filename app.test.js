const { validasiProduk } = require("./utils/validasi");

describe("Validasi Produk", () => {
    test("Nama produk tidak boleh kosong", () => {
        const hasil = validasiProduk({ nama: "", harga: 10000 });
        expect(hasil).toBe(false);
    });

    test("Harga tidak boleh minus", () => {
        const hasil = validasiProduk({ nama: "Americano", harga: -5000 });
        expect(hasil).toBe(false);
    });

    test("Produk valid dengan nama dan harga positif", () => {
        const hasil = validasiProduk({ nama: "Americano", harga: 10000 });
        expect(hasil).toBe(true);
    });
});