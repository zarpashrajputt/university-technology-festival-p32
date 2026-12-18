'use strict';
const mongoose = require('mongoose');
const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, required: true, default: 0 },
}, { timestamps: false });
module.exports = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
