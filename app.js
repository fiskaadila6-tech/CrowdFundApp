// =====================================================
// KONFIGURASI: isi alamat kontrak setelah deploy di Remix
// =====================================================
const CONTRACT_ADDRESS = "ISI_ALAMAT_KONTRAK_DI_SINI";

// ABI (format human-readable, didukung ethers v6)
const ABI = [
  "function jumlahKampanye() view returns (uint256)",
  "function getKampanye(uint256 id) view returns (uint256 id, address pembuat, string judul, uint256 target, uint256 deadline, uint256 terkumpul, uint8 status)",
  "function donasiDari(uint256 id, address donatur) view returns (uint256)",
  "function buatKampanye(string judul, uint256 target, uint256 durasiMenit) returns (uint256)",
  "function donasi(uint256 id) payable",
  "function cairkanDana(uint256 id)",
  "function refund(uint256 id)"
];

const NAMA_STATUS = ["Aktif", "Target Tercapai", "Gagal", "Sudah Dicairkan"];
const KELAS_STATUS = ["aktif", "berhasil", "gagal", "dicairkan"];

const NAMA_DOMPET = { rabby: "Rabby Wallet", metamask: "MetaMask" };
const LABEL_AWAL = {
  rabby: "🐰 Hubungkan Rabby Wallet",
  metamask: "🦊 Hubungkan MetaMask"
};

let provider, signer, kontrak, akun;

const $ = (id) => document.getElementById(id);

// ---------- Pesan di kotak bawah ----------
function tampilPesan(teks, jenis = "info") {
  const el = $("pesan");
  el.textContent = teks;
  el.className = "pesan" + (jenis === "galat" ? " galat" : jenis === "sukses" ? " sukses" : "");
}

function pesanGalat(e) {
  return e.reason || e.shortMessage || (e.info && e.info.error && e.info.error.message) || e.message || "Terjadi kesalahan";
}

// ---------- Deteksi dompet (EIP-6963) ----------
// Standar ini memungkinkan Rabby dan MetaMask terpasang bersamaan tanpa bentrok.
const dompetTersedia = {};

window.addEventListener("eip6963:announceProvider", (e) => {
  const { info, provider: p } = e.detail;
  if (info.rdns === "io.metamask") dompetTersedia.metamask = p;
  else if (info.rdns === "io.rabby") dompetTersedia.rabby = p;
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

function cariProvider(jenis) {
  if (dompetTersedia[jenis]) return dompetTersedia[jenis];

  // Cadangan untuk dompet yang belum mendukung EIP-6963
  const semua = window.ethereum && window.ethereum.providers ? window.ethereum.providers : window.ethereum ? [window.ethereum] : [];
  return semua.find((p) =>
    jenis === "rabby" ? p.isRabby : p.isMetaMask && !p.isRabby && !p.isBraveWallet
  );
}

// ---------- Koneksi ----------
async function hubungkan(jenis) {
  const nama = NAMA_DOMPET[jenis];
  const eth = cariProvider(jenis);

  if (!eth) return tampilPesan(nama + " tidak terdeteksi. Pasang ekstensinya terlebih dahulu.", "galat");
  if (!ethers.isAddress(CONTRACT_ADDRESS)) return tampilPesan("Alamat kontrak belum diisi di app.js.", "galat");

  try {
    provider = new ethers.BrowserProvider(eth);
    await provider.send("eth_requestAccounts", []);
    signer = await provider.getSigner();
    akun = await signer.getAddress();
    kontrak = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);

    // Tandai tombol yang aktif
    Object.keys(NAMA_DOMPET).forEach((j) => {
      const tombol = $(j === "rabby" ? "btnRabby" : "btnMetamask");
      tombol.textContent = LABEL_AWAL[j];
      tombol.classList.remove("terhubung");
    });
    const aktif = $(jenis === "rabby" ? "btnRabby" : "btnMetamask");
    aktif.textContent = (jenis === "rabby" ? "🐰 " : "🦊 ") + nama + " Terhubung";
    aktif.classList.add("terhubung");

    $("infoAkun").textContent = "Terhubung via " + nama + ": " + akun;
    $("bagianBuat").hidden = false;
    $("bagianDaftar").hidden = false;

    eth.on("accountsChanged", () => window.location.reload());
    eth.on("chainChanged", () => window.location.reload());

    await muatData();
    tampilPesan("Silakan pilih kampanye di atas untuk berdonasi, atau buat kampanye baru.");
  } catch (e) {
    tampilPesan(pesanGalat(e), "galat");
  }
}

// ---------- Memuat data dari blockchain ----------
async function muatData() {
  try {
    const jumlah = Number(await kontrak.jumlahKampanye());
    const daftar = [];

    for (let i = 0; i < jumlah; i++) {
      const k = await kontrak.getKampanye(i);
      const donasiku = await kontrak.donasiDari(i, akun);
      daftar.push({
        id: Number(k[0]),
        pembuat: k[1],
        judul: k[2],
        target: k[3],
        deadline: Number(k[4]),
        terkumpul: k[5],
        status: Number(k[6]),
        donasiku
      });
    }

    tampilDaftar(daftar.reverse()); // kampanye terbaru di atas
  } catch (e) {
    tampilPesan(pesanGalat(e), "galat");
  }
}

function sisaWaktu(deadline) {
  const detik = deadline - Math.floor(Date.now() / 1000);
  if (detik <= 0) return "Waktu habis";
  const menit = Math.floor(detik / 60);
  if (menit >= 60) return Math.floor(menit / 60) + " jam " + (menit % 60) + " menit lagi";
  return menit + " menit " + (detik % 60) + " detik lagi";
}

function elemen(tag, kelas, teks) {
  const el = document.createElement(tag);
  if (kelas) el.className = kelas;
  if (teks !== undefined) el.textContent = teks; // textContent mencegah XSS
  return el;
}

function buatTombol(teks, kelas, aksi) {
  const t = elemen("button", kelas, teks);
  t.addEventListener("click", aksi);
  return t;
}

function tampilDaftar(daftar) {
  const wadah = $("daftarKampanye");
  wadah.innerHTML = "";
  $("kosong").hidden = daftar.length > 0;

  daftar.forEach((k) => {
    const kartu = elemen("article", "kartu");
    const milikku = k.pembuat.toLowerCase() === akun.toLowerCase();
    const persen = Number((k.terkumpul * 10000n) / k.target) / 100;

    const bar = elemen("div", "bar");
    const isi = elemen("div");
    isi.style.width = Math.min(persen, 100) + "%";
    bar.appendChild(isi);

    kartu.append(
      elemen("h3", "", k.judul),
      elemen("span", "lencana " + KELAS_STATUS[k.status], NAMA_STATUS[k.status]),
      elemen("div", "angka-besar", ethers.formatEther(k.terkumpul)),
      elemen("div", "redup", "ETH terkumpul dari target " + ethers.formatEther(k.target) + " ETH (" + persen.toFixed(1) + "%)"),
      bar
    );

    if (k.status <= 1) kartu.appendChild(elemen("div", "redup", sisaWaktu(k.deadline)));

    kartu.appendChild(
      elemen("div", "redup", "Pembuat: " + k.pembuat.slice(0, 6) + "..." + k.pembuat.slice(-4) + (milikku ? " (Anda)" : ""))
    );

    if (k.donasiku > 0n) {
      kartu.appendChild(elemen("div", "redup", "Donasi Anda: " + ethers.formatEther(k.donasiku) + " ETH"));
    }

    // Tombol aksi sesuai status
    const aksi = elemen("div", "aksi");
    const sudahBerakhir = k.deadline <= Math.floor(Date.now() / 1000);

    if (k.status <= 1 && !sudahBerakhir) {
      const input = elemen("input");
      input.type = "number";
      input.min = "0";
      input.step = "0.001";
      input.placeholder = "Jumlah (ETH)";
      aksi.append(input, buatTombol("Donasi ke " + k.judul, "btn-hijau", () => donasi(k.id, input.value)));
    }
    if (k.status === 1 && milikku) {
      aksi.appendChild(buatTombol("Cairkan Dana", "btn-hijau", () => cairkan(k.id)));
    }
    if (k.status === 2 && k.donasiku > 0n) {
      aksi.appendChild(buatTombol("Refund Donasi", "btn-merah", () => refund(k.id)));
    }

    kartu.appendChild(aksi);
    wadah.appendChild(kartu);
  });
}

// ---------- Kirim transaksi ----------
async function kirimTransaksi(aksi, pesanSukses) {
  try {
    tampilPesan("Menunggu konfirmasi di dompet Anda...");
    const tx = await aksi();
    tampilPesan("Transaksi diproses, mohon tunggu...");
    await tx.wait();
    await muatData();
    tampilPesan(pesanSukses, "sukses");
    return true;
  } catch (e) {
    tampilPesan(pesanGalat(e), "galat");
    return false;
  }
}

async function buatKampanye() {
  const judul = $("inputJudul").value.trim();
  const target = $("inputTarget").value;
  const durasi = $("inputDurasi").value;

  if (!judul || !(Number(target) > 0) || !(Number(durasi) >= 1)) {
    return tampilPesan("Isi judul, target (> 0), dan durasi (minimal 1 menit) dengan benar.", "galat");
  }

  const berhasil = await kirimTransaksi(
    () => kontrak.buatKampanye(judul, ethers.parseEther(target), BigInt(Math.floor(Number(durasi)))),
    "Kampanye berhasil dibuat."
  );
  if (berhasil) {
    $("inputJudul").value = "";
    $("inputTarget").value = "";
    $("inputDurasi").value = "";
  }
}

function donasi(id, jumlahEth) {
  if (!(Number(jumlahEth) > 0)) return tampilPesan("Masukkan jumlah donasi yang valid.", "galat");
  kirimTransaksi(
    () => kontrak.donasi(id, { value: ethers.parseEther(jumlahEth) }),
    "Terima kasih! Donasi Anda tercatat di blockchain."
  );
}

function cairkan(id) {
  kirimTransaksi(() => kontrak.cairkanDana(id), "Dana berhasil dicairkan ke dompet Anda.");
}

function refund(id) {
  kirimTransaksi(() => kontrak.refund(id), "Refund berhasil dikembalikan ke dompet Anda.");
}

// ---------- Event listener ----------
$("btnRabby").addEventListener("click", () => hubungkan("rabby"));
$("btnMetamask").addEventListener("click", () => hubungkan("metamask"));
$("btnBuat").addEventListener("click", buatKampanye);
$("btnMuat").addEventListener("click", muatData);
