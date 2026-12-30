/**
 * Willskrakt Local Dynamic Server (Zero dependencies, Convex-ready schema)
 * Serves static + clean URLs AND provides REST APIs for:
 *   /api/blogs, /api/jobs, /api/leads, /api/applications, /api/auth
 * Later, these /api/* calls can be swapped directly for Convex queries/mutations.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 5500;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');

const ADMIN_USER = process.env.WK_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.WK_ADMIN_PASS || 'willskrakt2026';
const ACTIVE_TOKENS = new Set();
const LEAD_RATE = new Map();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;

function checkLeadRate(ip) {
    const now = Date.now();
    const recent = (LEAD_RATE.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX) return false;
    recent.push(now);
    LEAD_RATE.set(ip, recent);
    return true;
}

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.avif': 'image/avif',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.xml': 'application/xml',
    '.txt': 'text/plain'
};

function readData(name) {
    const file = path.join(DATA_DIR, `${name}.json`);
    if (!fs.existsSync(file)) return [];
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return [];
    }
}

function writeData(name, items) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, `${name}.json`), JSON.stringify(items, null, 2), 'utf8');
}

function sendJson(res, status, payload) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
}

function parseBody(req) {
    return new Promise((resolve, reject) => {
        let raw = '';
        req.on('data', chunk => {
            raw += chunk;
            if (raw.length > 2 * 1024 * 1024) reject(new Error('Body too large'));
        });
        req.on('end', () => {
            try {
                resolve(raw ? JSON.parse(raw) : {});
            } catch {
                reject(new Error('Invalid JSON'));
            }
        });
    });
}

function isAuthed(req) {
    const auth = req.headers['authorization'] || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    return token && ACTIVE_TOKENS.has(token);
}

function serveStatic(req, res, urlPath) {
    let clean = decodeURIComponent(urlPath.split('?')[0]);
    if (clean === '/') clean = '/index.html';

    // Prevent directory traversal
    let target = path.normalize(path.join(ROOT, clean));
    if (!target.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        if (fs.existsSync(target + '.html')) {
            target = target + '.html';
        } else {
            const notFound = path.join(ROOT, '404.html');
            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            return fs.createReadStream(notFound).pipe(res);
        }
    }

    const ext = path.extname(target).toLowerCase();
    const stat = fs.statSync(target);

    // Support HTTP Range requests for smooth MP4 video seeking/playback
    if ((ext === '.mp4' || ext === '.webm') && req.headers.range) {
        const range = req.headers.range;
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': (end - start) + 1,
            'Content-Type': MIME[ext] || 'application/octet-stream'
        });
        return fs.createReadStream(target, { start, end }).pipe(res);
    }

    res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size
    });
    fs.createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
    const urlPath = req.url.split('?')[0];

    try {
        // ── AUTH ──
        if (urlPath === '/api/auth' && req.method === 'POST') {
            const body = await parseBody(req);
            if (body.username === ADMIN_USER && body.password === ADMIN_PASS) {
                const token = crypto.randomBytes(24).toString('hex');
                ACTIVE_TOKENS.add(token);
                return sendJson(res, 200, { ok: true, token });
            }
            return sendJson(res, 401, { ok: false, error: 'Invalid credentials' });
        }

        // ── BLOGS ──
        if (urlPath === '/api/blogs' && req.method === 'GET') {
            const all = readData('blogs').sort((a, b) => b._creationTime - a._creationTime);
            const includeDrafts = req.url.includes('all=1') && isAuthed(req);
            return sendJson(res, 200, includeDrafts ? all : all.filter(b => b.published));
        }
        if (urlPath === '/api/blogs' && req.method === 'POST') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const b = await parseBody(req);
            const list = readData('blogs');
            const item = {
                _id: 'blog_' + crypto.randomBytes(5).toString('hex'),
                _creationTime: Date.now(),
                slug: (b.slug || b.title || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                category: b.category || 'Insights',
                readTime: b.readTime || '4 min read',
                author: b.author || 'Willskrakt Team',
                title: b.title || 'Untitled Post',
                excerpt: b.excerpt || '',
                coverImage: b.coverImage || 'assets/img/blog-modern-website.jpg',
                published: b.published !== false,
                content: b.content || '',
                ctaLabel: b.ctaLabel || 'Start a Project',
                ctaLink: b.ctaLink || 'contact'
            };
            list.unshift(item);
            writeData('blogs', list);
            return sendJson(res, 201, item);
        }
        if (urlPath.startsWith('/api/blogs/') && req.method === 'PATCH') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/blogs/', '');
            const patch = await parseBody(req);
            const list = readData('blogs');
            const idx = list.findIndex(x => x._id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
            list[idx] = { ...list[idx], ...patch };
            writeData('blogs', list);
            return sendJson(res, 200, list[idx]);
        }
        if (urlPath.startsWith('/api/blogs/') && req.method === 'DELETE') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/blogs/', '');
            writeData('blogs', readData('blogs').filter(x => x._id !== id));
            return sendJson(res, 200, { ok: true });
        }

        // ── JOBS ──
        if (urlPath === '/api/jobs' && req.method === 'GET') {
            const all = readData('jobs').sort((a, b) => b._creationTime - a._creationTime);
            const includeClosed = req.url.includes('all=1') && isAuthed(req);
            return sendJson(res, 200, includeClosed ? all : all.filter(j => j.isOpen && j.vacancies > 0));
        }
        if (urlPath === '/api/jobs' && req.method === 'POST') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const j = await parseBody(req);
            const list = readData('jobs');
            const item = {
                _id: 'job_' + crypto.randomBytes(5).toString('hex'),
                _creationTime: Date.now(),
                department: j.department || 'Engineering',
                title: j.title || 'New Role',
                vacancies: Number(j.vacancies) || 1,
                type: j.type || 'Full-Time',
                location: j.location || 'Hyderabad / Hybrid',
                summary: j.summary || '',
                stack: Array.isArray(j.stack) ? j.stack : String(j.stack || '').split(',').map(s => s.trim()).filter(Boolean),
                isOpen: j.isOpen !== false
            };
            list.unshift(item);
            writeData('jobs', list);
            return sendJson(res, 201, item);
        }
        if (urlPath.startsWith('/api/jobs/') && req.method === 'PATCH') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/jobs/', '');
            const patch = await parseBody(req);
            const list = readData('jobs');
            const idx = list.findIndex(x => x._id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
            list[idx] = { ...list[idx], ...patch };
            writeData('jobs', list);
            return sendJson(res, 200, list[idx]);
        }
        if (urlPath.startsWith('/api/jobs/') && req.method === 'DELETE') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/jobs/', '');
            writeData('jobs', readData('jobs').filter(x => x._id !== id));
            return sendJson(res, 200, { ok: true });
        }

        // ── CONCEPT PREVIEW (from #business interactive generator) ──
        if (urlPath === '/api/preview' && req.method === 'POST') {
            const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
            if (!checkLeadRate(ip + '_prev')) {
                return sendJson(res, 429, { ok: false, error: 'Too many previews. Please wait a few minutes.' });
            }
            const b = await parseBody(req);
            const idea = String(b.idea || '').trim().slice(0, 240);
            const group = String(b.group || 'Consumer & Retail').trim().slice(0, 60);
            const format = String(b.format || 'Ad / Reel').trim().slice(0, 40);
            if (!idea) {
                return sendJson(res, 400, { ok: false, error: 'Please enter a short line about your business.' });
            }

            const visuals = {
                'Consumer & Retail': 'assets/img/chai-2.jpg',
                'Local & Hospitality': 'assets/img/chai-4.jpg',
                'Real Estate & Spaces': 'assets/img/chai-1.jpg',
                'Tech & Digital': 'assets/img/chai-3.jpg',
                'Education & Creators': 'assets/img/chai-3.jpg',
                'Enterprise & Industrial': 'assets/img/chai-2.jpg'
            };

            const beats = format === 'Cartoon' || format === 'AI Character'
                ? [
                    `01 · Opening: A custom 3D character inspired by "${idea}" steps into frame.`,
                    `02 · Story: Shows the everyday problem your ${group.toLowerCase()} audience faces in a relatable visual beat.`,
                    `03 · Payoff: Your brand emblem and offer resolve the scene with a memorable sign-off.`
                ]
                : format === 'Brand Movie'
                ? [
                    `01 · Atmosphere: Cinematic wide shot setting the mood around "${idea}".`,
                    `02 · Emotion: Human-centered narrative showing why your craft matters.`,
                    `03 · Finale: Warm closing frame inviting viewers to take the next step.`
                ]
                : [
                    `01 · Hook (0–3s): Bold macro visual tailored to "${idea}" that stops the scroll.`,
                    `02 · Reveal (3–10s): Studio lighting, motion, and key benefit shown without clutter.`,
                    `03 · Action (10–15s): Clean brand frame driving viewers straight to your site or WhatsApp.`
                ];

            return sendJson(res, 200, {
                ok: true,
                title: `${format} Concept for ${idea}`,
                group,
                format,
                image: visuals[group] || 'assets/img/chai-2.jpg',
                beats
            });
        }

        // ── LEADS (from /contact) ──
        if (urlPath === '/api/leads' && req.method === 'GET') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            return sendJson(res, 200, readData('leads').sort((a, b) => b._creationTime - a._creationTime));
        }
        if (urlPath === '/api/leads' && req.method === 'POST') {
            const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
            if (!checkLeadRate(ip)) {
                return sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a few minutes and try again.' });
            }
            const l = await parseBody(req);
            // Honeypot & bot-speed spam protection
            if (l.website && String(l.website).trim() !== '') {
                return sendJson(res, 400, { ok: false, error: 'Invalid submission.' });
            }
            if (l._ts && (Date.now() - Number(l._ts)) < 800) {
                return sendJson(res, 400, { ok: false, error: 'Submission too fast. Please try again.' });
            }
            const name = String(l.name || '').trim().slice(0, 120);
            const email = String(l.email || '').trim().slice(0, 160);
            const phone = String(l.phone || '').trim().slice(0, 40);
            const message = String(l.message || '').trim().slice(0, 1000);
            const service = String(l.service || '').trim().slice(0, 120);
            if (!name) return sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
            if (!message) return sendJson(res, 400, { ok: false, error: 'Please tell us one line about your business.' });
            if (!phone && !email) return sendJson(res, 400, { ok: false, error: 'Please provide a phone number or email address.' });
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
            }
            if (phone && phone.replace(/\D/g, '').length < 7) {
                return sendJson(res, 400, { ok: false, error: 'Please enter a valid phone number.' });
            }
            const list = readData('leads');
            const item = {
                _id: 'lead_' + crypto.randomBytes(5).toString('hex'),
                _creationTime: Date.now(),
                name,
                email,
                phone,
                company: String(l.company || '').trim().slice(0, 120),
                service,
                budget: String(l.budget || '').trim().slice(0, 80),
                timeline: String(l.timeline || '').trim().slice(0, 80),
                message,
                status: 'New'
            };
            list.unshift(item);
            writeData('leads', list);
            return sendJson(res, 201, { ok: true, id: item._id });
        }
        if (urlPath.startsWith('/api/leads/') && req.method === 'PATCH') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/leads/', '');
            const patch = await parseBody(req);
            const list = readData('leads');
            const idx = list.findIndex(x => x._id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
            list[idx] = { ...list[idx], ...patch };
            writeData('leads', list);
            return sendJson(res, 200, list[idx]);
        }

        // ── JOB APPLICATIONS (from /careers) ──
        if (urlPath === '/api/applications' && req.method === 'GET') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            return sendJson(res, 200, readData('applications').sort((a, b) => b._creationTime - a._creationTime));
        }
        if (urlPath === '/api/applications' && req.method === 'POST') {
            const a = await parseBody(req);
            const list = readData('applications');
            const item = {
                _id: 'app_' + crypto.randomBytes(5).toString('hex'),
                _creationTime: Date.now(),
                role: a.role || '',
                name: a.name || '',
                email: a.email || '',
                portfolio: a.portfolio || '',
                note: a.note || '',
                stage: 'Applied'
            };
            list.unshift(item);
            writeData('applications', list);
            return sendJson(res, 201, { ok: true, id: item._id });
        }
        if (urlPath.startsWith('/api/applications/') && req.method === 'PATCH') {
            if (!isAuthed(req)) return sendJson(res, 401, { error: 'Unauthorized' });
            const id = urlPath.replace('/api/applications/', '');
            const patch = await parseBody(req);
            const list = readData('applications');
            const idx = list.findIndex(x => x._id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Not found' });
            list[idx] = { ...list[idx], ...patch };
            writeData('applications', list);
            return sendJson(res, 200, list[idx]);
        }

        // Static / clean HTML routes
        serveStatic(req, res, urlPath);
    } catch (err) {
        sendJson(res, 500, { error: err.message || 'Server error' });
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Willskrakt Dynamic Server running at http://127.0.0.1:${PORT}`);
    console.log(`Admin Dashboard: http://127.0.0.1:${PORT}/admin`);
});
