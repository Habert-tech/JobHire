const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const { validateProductionEnv } = require('./config/validateProductionEnv');
validateProductionEnv(process.env);

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const crypto = require('crypto');

const session = require('express-session');
const passport = require('passport');
const mongoose = require('mongoose');

// 2. Require passport config AFTER dotenv has loaded the environment variables
require('./config/passport');

// Import the updated Staff model
const Staff = require('./models/Staff');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { protect, authorizeRoles } = require('./middleware/authMiddleware');

// Import your Staff routes here once created
// const staffRoutes = require('./routes/staffRoutes'); 
const authRoutes = require('./routes/authRoutes');
const jobRoutes = require('./routes/jobRoutes');
const applicationRoutes = require('./routes/applicationRoutes');
const candidateRoutes = require('./routes/candidateRoutes');
const employerRoutes = require('./routes/employerRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');

const app = express();
const sessionSecret = process.env.SESSION_SECRET
    || (process.env.NODE_ENV === 'production' ? '' : crypto.randomBytes(32).toString('hex'));
const isProduction = process.env.NODE_ENV === 'production';

if (!sessionSecret) {
    throw new Error('SESSION_SECRET must be configured in production');
}

app.set('trust proxy', isProduction ? 1 : false);

// --- Middleware ---
app.use(helmet());

// Strict CORS configuration to allow Session ID cookies to pass between React and Express
const allowedOrigins = [...new Set([
    ...(process.env.CLIENT_URL || '').split(','),
    process.env.FRONTEND_URL
].filter(Boolean).map(origin => origin.trim().replace(/\/+$/, '')).filter(Boolean))];
if (!isProduction) {
    allowedOrigins.push('http://localhost:5173', 'http://localhost:5000');
}
app.use(cors({
    origin: [...new Set(allowedOrigins.filter(Boolean))],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'ngrok-skip-browser-warning']
}));

app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Please try again later.' }
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser()); // Added for TikTok CSRF state token

// --- Session & Passport Middleware ---
app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: isProduction,
        httpOnly: true, // Prevents client-side JS from accessing the session cookie
        sameSite: isProduction ? 'none' : 'lax'
    }
}));

app.use(passport.initialize());
app.use(passport.session());

// Serialize user ID into the session
passport.serializeUser((user, done) => done(null, user.id));

// Deserialize user from the database using the ID in the session
passport.deserializeUser(async(id, done) => {
    try {
        const user = await Staff.findById(id);
        done(null, user);
    } catch (error) {
        done(error, null);
    }
});

connectDB();

// --- API Routes ---
// app.use('/api/staff', staffRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/candidates', candidateRoutes);
app.use('/api/employer', employerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', aiRoutes);
app.use('/api/payments', require('./routes/paymentRoutes'));

app.get('/api/health', (req, res) => {
    const databaseReady = mongoose.connection.readyState === 1;
    return res.status(databaseReady ? 200 : 503).json({
        status: databaseReady ? 'ok' : 'not_ready',
        services: {
            api: 'up',
            database: databaseReady ? 'up' : 'down'
        }
    });
});

// Endpoint for Dashboard Analytics
// Protected this route with the double layer security middleware
app.get('/api/users', protect, authorizeRoles(Staff.ROLES.ADMIN), async(req, res) => {
    try {
        // Fetch users from the Staff model, selecting only name and email for the frontend chart
        const users = await Staff.find({}, 'name email');
        res.status(200).json(users);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// --- TikTok OAuth Routes (Manual Implementation via Session) ---
app.get('/auth/tiktok', (req, res) => {
    const csrfState = Math.random().toString(36).substring(7);
    res.cookie('csrfState', csrfState, { maxAge: 60000 });

    const url = `https://www.tiktok.com/v2/auth/authorize/?client_key=${process.env.TIKTOK_CLIENT_KEY}&scope=user.info.basic&response_type=code&redirect_uri=${process.env.BACKEND_URL}/auth/tiktok/callback&state=${csrfState}`;
    res.redirect(url);
});

app.get('/auth/tiktok/callback', async(req, res) => {
    const { code } = req.query;
    const clientUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173';

    try {
        // Exchange authorization code for token
        const tokenResponse = await axios.post('https://open.tiktokapis.com/v2/oauth/token/', {
            client_key: process.env.TIKTOK_CLIENT_KEY,
            client_secret: process.env.TIKTOK_CLIENT_SECRET,
            code: code,
            grant_type: 'authorization_code',
            redirect_uri: `${process.env.BACKEND_URL}/auth/tiktok/callback`
        }, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

        const accessToken = tokenResponse.data.access_token;

        // Fetch User Profile Data
        const userResponse = await axios.get('https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name', {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });

        const tiktokUser = userResponse.data.data.user;

        // Check if user exists or save to MongoDB
        let existingStaff = await Staff.findOne({ tiktokId: tiktokUser.open_id });

        if (!existingStaff) {
            existingStaff = await new Staff({
                tiktokId: tiktokUser.open_id,
                name: tiktokUser.display_name,
                isVerified: true
            }).save();
        }

        // Establish passport session login manually for TikTok
        req.login(existingStaff, (err) => {
            if (err) throw err;
            res.redirect(`${clientUrl}/dashboard`);
        });

    } catch (error) {
        console.error("TikTok Auth Error:", error);
        res.redirect(`${clientUrl}/login`);
    }
});

// Basic health check route
app.get('/', (req, res) => {
    res.status(200).json({ message: 'JobHire API is running...' });
});

app.get('/api/health', (req, res) => {
    res.status(200).json({ success: true, status: 'ok' });
});

app.use('/api', (req, res) => {
    return res.status(404).json({ success: false, message: 'Route not found' });
});

// Catch-all route and global error handler
app.use(notFound);
app.use(errorHandler);

// --- Server Initialization ---
const PORT = Number(process.env.PORT) || 5000;
const MODE = process.env.NODE_ENV || 'development';

app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Listening at http://localhost:${PORT} (${MODE} mode)`);
});