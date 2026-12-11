// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title CrowdFund - Sistem donasi transparan berbasis Ethereum
/// @notice Satu kontrak mengelola banyak kampanye. Dana hanya bisa dicairkan jika target
///         tercapai, dan donatur bisa refund otomatis jika kampanye gagal.
contract CrowdFund {
    enum Status { Aktif, Berhasil, Gagal, Dicairkan }

    struct Kampanye {
        uint256 id;
        address pembuat;
        string judul;
        uint256 target;     // dalam wei
        uint256 deadline;   // timestamp
        uint256 terkumpul;  // total donasi (wei)
        bool dicairkan;
    }

    Kampanye[] private daftarKampanye;

    // idKampanye => alamat donatur => jumlah donasi (wei)
    mapping(uint256 => mapping(address => uint256)) public donasiDari;

    event KampanyeDibuat(uint256 indexed id, address indexed pembuat, string judul, uint256 target);
    event DonasiMasuk(uint256 indexed id, address indexed donatur, uint256 jumlah);
    event DanaDicairkan(uint256 indexed id, address indexed pembuat, uint256 jumlah);
    event RefundDiberikan(uint256 indexed id, address indexed donatur, uint256 jumlah);

    modifier kampanyeAda(uint256 _id) {
        require(_id < daftarKampanye.length, "Kampanye tidak ada");
        _;
    }

    // ---------- Fungsi Pembuat Kampanye ----------

    function buatKampanye(
        string calldata _judul,
        uint256 _target,
        uint256 _durasiMenit
    ) external returns (uint256) {
        require(bytes(_judul).length > 0, "Judul tidak boleh kosong");
        require(_target > 0, "Target harus lebih dari 0");
        require(_durasiMenit > 0, "Durasi harus lebih dari 0");

        uint256 id = daftarKampanye.length;
        daftarKampanye.push(
            Kampanye(id, msg.sender, _judul, _target, block.timestamp + _durasiMenit * 1 minutes, 0, false)
        );

        emit KampanyeDibuat(id, msg.sender, _judul, _target);
        return id;
    }

    function cairkanDana(uint256 _id) external kampanyeAda(_id) {
        Kampanye storage k = daftarKampanye[_id];
        require(msg.sender == k.pembuat, "Hanya pembuat kampanye");
        require(_hitungStatus(k) == Status.Berhasil, "Target belum tercapai");

        k.dicairkan = true;              // Effects dulu
        uint256 jumlah = k.terkumpul;

        (bool ok, ) = payable(k.pembuat).call{value: jumlah}(""); // Interactions
        require(ok, "Transfer gagal");

        emit DanaDicairkan(_id, k.pembuat, jumlah);
    }

    // ---------- Fungsi Donatur ----------

    function donasi(uint256 _id) external payable kampanyeAda(_id) {
        Kampanye storage k = daftarKampanye[_id];
        require(msg.value > 0, "Donasi harus lebih dari 0");
        require(!k.dicairkan && block.timestamp < k.deadline, "Kampanye sudah berakhir");

        k.terkumpul += msg.value;
        donasiDari[_id][msg.sender] += msg.value;

        emit DonasiMasuk(_id, msg.sender, msg.value);
    }

    // Pola Checks-Effects-Interactions untuk mencegah reentrancy
    function refund(uint256 _id) external kampanyeAda(_id) {
        require(_hitungStatus(daftarKampanye[_id]) == Status.Gagal, "Refund tidak tersedia");

        uint256 jumlah = donasiDari[_id][msg.sender];   // Checks
        require(jumlah > 0, "Tidak ada donasi");

        donasiDari[_id][msg.sender] = 0;                // Effects

        (bool ok, ) = payable(msg.sender).call{value: jumlah}(""); // Interactions
        require(ok, "Refund gagal");

        emit RefundDiberikan(_id, msg.sender, jumlah);
    }

    // ---------- Fungsi Baca ----------

    function jumlahKampanye() external view returns (uint256) {
        return daftarKampanye.length;
    }

    function getKampanye(uint256 _id)
        external
        view
        kampanyeAda(_id)
        returns (
            uint256 id,
            address pembuat,
            string memory judul,
            uint256 target,
            uint256 deadline,
            uint256 terkumpul,
            Status status
        )
    {
        Kampanye storage k = daftarKampanye[_id];
        return (k.id, k.pembuat, k.judul, k.target, k.deadline, k.terkumpul, _hitungStatus(k));
    }

    // Status dihitung otomatis dari kondisi saat ini
    function _hitungStatus(Kampanye storage k) internal view returns (Status) {
        if (k.dicairkan) return Status.Dicairkan;
        if (k.terkumpul >= k.target) return Status.Berhasil;
        if (block.timestamp >= k.deadline) return Status.Gagal;
        return Status.Aktif;
    }
}
