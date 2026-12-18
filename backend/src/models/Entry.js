'use strict';
const mongoose = require('mongoose');
const rosterMemberSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  division: { type: String, enum: ['A', 'B', 'C'], required: true },
}, { _id: false });
const entrySchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  eventCode: { type: String, required: true, index: true },
  type: { type: String, enum: ['workshop', 'team'], required: true },
  entrant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  teamName: { type: String, default: null },
  captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rosterSnapshot: { type: [rosterMemberSchema], required: true },
  memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  division: { type: String, enum: ['A', 'B', 'C'], required: true },
  submittedAt: { type: Date, required: true },
  requestSeq: { type: Number, required: true, unique: true, index: true },
  confirmedAt: { type: Date, default: null },
  status: { type: String, enum: ['confirmed', 'waiting', 'withdrawn', 'expired'], required: true, index: true },
  withdrawalReason: { type: String, default: null },
  withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  withdrawnAt: { type: Date, default: null },
}, { timestamps: false });
// Nobody in two active entries for same event (multikey memberIds).
entrySchema.index({ event: 1, memberIds: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['confirmed', 'waiting'] } } });
entrySchema.index({ event: 1, status: 1, division: 1, requestSeq: 1 });
module.exports = mongoose.models.Entry || mongoose.model('Entry', entrySchema);
