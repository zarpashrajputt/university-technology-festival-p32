'use strict';
const mongoose = require('mongoose');
const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdAt: { type: Date, required: true },
  eventCode: { type: String, default: null },
  action: { type: String, required: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  entry: { type: mongoose.Schema.Types.ObjectId, ref: 'Entry', default: null },
  refLabel: { type: String, default: null },
  message: { type: String, required: true },
  read: { type: Boolean, required: true, default: false, index: true },
  readAt: { type: Date, default: null },
}, { timestamps: false });
module.exports = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
