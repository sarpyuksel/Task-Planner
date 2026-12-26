// Testler ve yerel deneme için küçük statik sunucu
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const KOK = path.resolve(__dirname, "..");
const TUR = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };

// degistir(yol, metin): testler yeni sürüm yayınlanmış gibi içerik değiştirebilir
function sunucuAc(port = 0, degistir) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const dosya = path.join(KOK, p);
    if (!dosya.startsWith(KOK + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(dosya, (err, veri) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": (TUR[path.extname(dosya)] || "application/octet-stream") + "; charset=utf-8", "Cache-Control": "no-store" });
      res.end(degistir ? degistir(p, veri) : veri);
    });
  });
  return new Promise(ok => s.listen(port, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${s.address().port}/`, kapat: () => new Promise(k => s.close(k)) })));
}
module.exports = { sunucuAc };

if (require.main === module) sunucuAc(8000).then(s => console.log("Flow yerelde: " + s.url + "  (durdurmak için Ctrl+C)"));
