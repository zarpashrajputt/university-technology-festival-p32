'use strict';

const mongoose = require('mongoose');
const { config } = require('./config');

async function connectDb() {
  mongoose.set('strictQuery', true);
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(config.mongoUri);
  }
  return mongoose.connection;
}

module.exports = { connectDb };
