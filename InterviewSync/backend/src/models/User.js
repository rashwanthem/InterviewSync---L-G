const mongoose = require('mongoose');
const { ROLES, USER_STATUS } = require('../constants/domain');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
      index: true,
    },
    phone: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: Object.values(USER_STATUS),
      default: USER_STATUS.ACTIVE,
      index: true,
    },
    mustChangePassword: { type: Boolean, default: false },
    onboardingPending: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.pre('save', function syncActiveStatus(next) {
  this.isActive = this.status === USER_STATUS.ACTIVE;
  next();
});

module.exports = mongoose.model('User', userSchema);
