'use strict';
const mongoose = require('mongoose');
const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  eventCode: { type: String, required: true, index: true },
  captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  locked: { type: Boolean, required: true, default: false },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { timestamps: false });
// One team per person per competition.
teamSchema.index({ event: 1, members: 1 }, { unique: true });
module.exports = mongoose.models.Team || mongoose.model('Team', teamSchema);
