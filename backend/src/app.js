'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { config } = require('./config');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const publicRoutes = require('./routes/public');
const participantRoutes = require('./routes/participant');
const organizerRoutes = require('./routes/organizer');
const adminRoutes = require('./routes/admin');

const app = express();

app.disable('x-powered-by');
// Render/Railway terminate HTTPS at their proxy; trust it for secure cookies.
app.set('trust proxy', 1);
app.use(helmet());
app.use((req, res, next) => {
  cors({
    origin(origin, callback) {
      // Non-browser clients (curl, health checks) send no Origin. Same-origin
      // requests (frontend and API on one Vercel domain) are always allowed.
      const sameOrigin = origin && req.headers.host && origin.replace(/^https?:\/\//, '') === req.headers.host;
      if (!origin || sameOrigin || config.clientOrigins.includes(origin.replace(/\/$/, ''))) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
    },
    credentials: true,
  })(req, res, next);
});
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', profileId: 'P32', service: 'University Technology Festival API' });
});

app.use('/api/auth', authRoutes);
app.use('/api/participant', participantRoutes);
app.use('/api/organizer', organizerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', publicRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
