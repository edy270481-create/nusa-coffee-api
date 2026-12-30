function validasiProduk(data) {
    if (!data || typeof data !== "object") return false;
    if (!data.nama || typeof data.nama !== "string" || data.nama.trim() === "") return false;
    if (typeof data.harga !== "number" || data.harga <= 0) return false;
    return true;
}

module.exports = { validasiProduk };