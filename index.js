const express = require('express');
const cors = require('cors');
const axios = require('axios');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' })); // Allow large JSON payloads

// Environment Variables
const GH_TOKEN = process.env.GH_TOKEN;
const GH_USERNAME = process.env.GH_USERNAME;
const GH_REPO = process.env.GH_REPO;
const GH_FILE_PATH = process.env.GH_FILE_PATH || 'database/vocab.json';
const API_KEY = process.env.API_KEY;
const PIN = process.env.PIN;

// Authentication Middleware
const authenticate = (req, res, next) => {
    const reqApiKey = req.headers['x-api-key'];
    const reqPin = req.headers['x-pin'];

    if (!reqApiKey || !reqPin) {
        return res.status(401).json({ error: 'Akses ditolak: Header x-api-key atau x-pin tidak ditemukan.' });
    }

    if (reqApiKey !== API_KEY || reqPin !== PIN) {
        return res.status(403).json({ error: 'Akses ditolak: API Key atau PIN salah.' });
    }

    next();
};

// Helper: GitHub API URL
const getGithubUrl = () => `https://api.github.com/repos/${GH_USERNAME}/${GH_REPO}/contents/${GH_FILE_PATH}`;

// Helper: Axios config for GitHub (Raw)
const getGithubRawConfig = () => ({
    headers: {
        Authorization: `Bearer ${GH_TOKEN}`,
        Accept: 'application/vnd.github.v3.raw',
    }
});

// GET: Read data from GitHub
app.get('/api/vocab', authenticate, async (req, res) => {
    try {
        const response = await axios.get(getGithubUrl(), getGithubRawConfig());
        const jsonData = response.data;
        let sha = response.headers.etag;
        if (sha) {
            sha = sha.replace(/W\//g, '').replace(/"/g, ''); // Extract SHA from ETag
        }
        
        res.json({ success: true, data: jsonData, sha: sha });
    } catch (error) {
        if (error.response && error.response.status === 404) {
            // File doesn't exist yet, return empty database structure
            return res.json({ success: true, data: {}, isNew: true });
        }
        console.error('Error reading from GitHub:', error.response?.data || error.message);
        res.status(500).json({ error: 'Gagal membaca data dari GitHub database.' });
    }
});

// POST: Write/Update data in GitHub
app.post('/api/vocab', authenticate, async (req, res) => {
    try {
        const newData = req.body;
        
        if (!newData) {
            return res.status(400).json({ error: 'Body request tidak boleh kosong.' });
        }

        // 1. Get current SHA (required by GitHub API to update a file)
        let currentSha = null;
        try {
            const checkResponse = await axios.head(getGithubUrl(), getGithubRawConfig());
            let sha = checkResponse.headers.etag;
            if (sha) {
                currentSha = sha.replace(/W\//g, '').replace(/"/g, '');
            }
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                throw error;
            }
        }

        // 2. Encode new data to base64
        const contentBase64 = Buffer.from(JSON.stringify(newData, null, 2)).toString('base64');

        // 3. Push to GitHub
        const payload = {
            message: 'chore(db): update vocabulary database',
            content: contentBase64,
        };
        
        // We still need the standard config for PUT since we're writing
        const putConfig = {
            headers: {
                Authorization: `Bearer ${GH_TOKEN}`,
                Accept: 'application/vnd.github.v3+json',
            }
        };

        if (currentSha) {
            payload.sha = currentSha;
        }

        const updateResponse = await axios.put(getGithubUrl(), payload, putConfig);

        res.json({ 
            success: true, 
            message: 'Database berhasil diupdate di GitHub!', 
            commit: updateResponse.data.commit.sha 
        });
    } catch (error) {
        console.error('Error writing to GitHub:', error.response?.data || error.message);
        res.status(500).json({ error: 'Gagal menulis data ke GitHub database.' });
    }
});

// Default route
app.get('/', (req, res) => {
    res.json({ message: '🚀 Backend Kosakata Rusia berjalan dengan baik!' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

module.exports = app; // Required for Vercel Serverless Functions
