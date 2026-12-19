require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_dispendukcapil1',
  dateStrings: true,
  waitForConnections: true,
  connectionLimit: 10,
});


// Cek koneksi database
app.get('/api/health', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS ok');
    const [tables] = await pool.query('SHOW TABLES');
    res.json({
      connected: rows[0]?.ok === 1,
      database: process.env.DB_NAME || 'db_dispendukcapil1',
      tableCount: tables.length,
    });
  } catch (err) {
    res.status(500).json({ connected: false, error: err.message });
  }
});

// Ringkasan dashboard
app.get('/api/summary', async (req, res) => {
  try {
    const [[penduduk]] = await pool.query('SELECT COUNT(*) AS total FROM penduduk');
    const [[kk]] = await pool.query('SELECT COUNT(*) AS total FROM kartu_keluarga');
    const [[permohonan]] = await pool.query('SELECT COUNT(*) AS total FROM permohonan_layanan');
    const [[dokumen]] = await pool.query('SELECT COUNT(*) AS total FROM dokumen_terbit');
    res.json({
      penduduk: penduduk.total,
      kartu_keluarga: kk.total,
      permohonan: permohonan.total,
      dokumen_terbit: dokumen.total,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CRUD Penduduk
app.get('/api/penduduk', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    let sql = `
      SELECT p.*, kk.alamat_detail, kk.rt, kk.rw, w.nama_kecamatan, w.nama_kelurahan
      FROM penduduk p
      LEFT JOIN kartu_keluarga kk ON p.no_kk = kk.no_kk
      LEFT JOIN wilayah w ON kk.id_wilayah = w.id_wilayah
    `;
    const params = [];
    if (q) {
      sql += ' WHERE p.nik LIKE ? OR p.nama LIKE ? OR p.no_kk LIKE ?';
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY p.nama ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/penduduk', async (req, res) => {
  try {
    const {
      nik,
      no_kk,
      nama,
      tempat_lahir,
      tgl_lahir,
      jenis_kelamin,
      status_hubungan_keluarga,
      status_perkawinan,
      status_kependudukan,
    } = req.body;

    await pool.query(
      `INSERT INTO penduduk
        (nik, no_kk, nama, tempat_lahir, tgl_lahir, jenis_kelamin, status_hubungan_keluarga, status_perkawinan, status_kependudukan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nik,
        no_kk,
        nama,
        tempat_lahir,
        tgl_lahir,
        jenis_kelamin,
        status_hubungan_keluarga,
        status_perkawinan,
        status_kependudukan,
      ]
    );
    res.status(201).json({ message: 'Data penduduk berhasil ditambahkan' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/penduduk/:nik', async (req, res) => {
  try {
    const { nik } = req.params;
    const {
      no_kk,
      nama,
      tempat_lahir,
      tgl_lahir,
      jenis_kelamin,
      status_hubungan_keluarga,
      status_perkawinan,
      status_kependudukan,
    } = req.body;

    const [result] = await pool.query(
      `UPDATE penduduk SET
        no_kk = ?, nama = ?, tempat_lahir = ?, tgl_lahir = ?, jenis_kelamin = ?,
        status_hubungan_keluarga = ?, status_perkawinan = ?, status_kependudukan = ?
       WHERE nik = ?`,
      [
        no_kk,
        nama,
        tempat_lahir,
        tgl_lahir,
        jenis_kelamin,
        status_hubungan_keluarga,
        status_perkawinan,
        status_kependudukan,
        nik,
      ]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'NIK tidak ditemukan' });
    res.json({ message: 'Data penduduk berhasil diperbarui' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/penduduk/:nik', async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM penduduk WHERE nik = ?', [req.params.nik]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'NIK tidak ditemukan' });
    res.json({ message: 'Data penduduk berhasil dihapus' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// CRUD Permohonan Layanan
app.get('/api/permohonan', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT pl.*, p.nama AS nama_pemohon, jl.nama_layanan
      FROM permohonan_layanan pl
      JOIN penduduk p ON pl.nik = p.nik
      JOIN jenis_layanan jl ON pl.id_layanan = jl.id_layanan
      ORDER BY pl.id_permohonan DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/permohonan', async (req, res) => {
  try {
    const { id_permohonan, nik, id_layanan, status } = req.body;
    await pool.query(
      'INSERT INTO permohonan_layanan (id_permohonan, nik, id_layanan, status) VALUES (?, ?, ?, ?)',
      [id_permohonan, nik, id_layanan, status || 'Menunggu Cek']
    );
    res.status(201).json({ message: 'Permohonan berhasil dibuat' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/permohonan/:id', async (req, res) => {
  try {
    const { status } = req.body;
    const [result] = await pool.query(
      'UPDATE permohonan_layanan SET status = ? WHERE id_permohonan = ?',
      [status, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Permohonan tidak ditemukan' });
    res.json({ message: 'Status permohonan diperbarui' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/permohonan/:id', async (req, res) => {
  try {
    const [result] = await pool.query(
      'DELETE FROM permohonan_layanan WHERE id_permohonan = ?',
      [req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Permohonan tidak ditemukan' });
    res.json({ message: 'Permohonan dihapus' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Master Layanan (untuk dropdown form)
app.get('/api/layanan', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM jenis_layanan ORDER BY id_layanan ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Superadmin server berjalan di http://localhost:${PORT}`);
});
