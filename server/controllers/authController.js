import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import { generateToken } from '../utils/jwt.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
// Compared against when the email is unknown, so "no such user" takes as long as "wrong password".
const DUMMY_HASH = bcrypt.hashSync('collabo-dummy-password', 10);

const cleanName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const validAvatar = (v) => typeof v === 'string' && v.length <= 300 && /^https:\/\/[^\s"'<>]+$/.test(v);


// @desc    Register a new user
// @route   POST /api/auth/register
export const register = async (req, res, next) => {
  try {
    const { password, avatar, bio } = req.body;
    const name = cleanName(req.body.name);
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide name, email and password'
      });
    }
    if (name.length < 2 || name.length > 50) return res.status(400).json({ success: false, message: 'Name must be 2 to 50 characters' });
    if (email.length > 254 || !EMAIL_RE.test(email)) return res.status(400).json({ success: false, message: 'Please use a valid email address' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      return res.status(400).json({ success: false, message: 'Password must be 8 to 72 characters' });
    }
    if (avatar !== undefined && avatar !== '' && !validAvatar(avatar)) return res.status(400).json({ success: false, message: 'Avatar must be an https image URL' });
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 200)) return res.status(400).json({ success: false, message: 'Bio can be up to 200 characters' });

    // Check if user already exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email already exists'
      });
    }

    const user = await User.create({
      name,
      email,
      password,
      avatar: avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`,
      bio: bio || ''
    });

    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        bio: user.bio,
        color: user.color
      }
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Login user & get token
// @route   POST /api/auth/login
export const login = async (req, res, next) => {
  try {
    const { password } = req.body;
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!email || typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    // Check for user
    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      res.locals.loginFailed?.();
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check if password matches
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      res.locals.loginFailed?.();
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    res.locals.loginOk?.();
    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        bio: user.bio,
        color: user.color
      }
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
export const getMe = async (req, res) => {
  res.status(200).json({
    success: true,
    user: req.user
  });
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
export const updateProfile = async (req, res, next) => {
  try {
    const { bio, avatar, color } = req.body;
    const name = req.body.name === undefined ? undefined : cleanName(req.body.name);
    if (name !== undefined && (name.length < 2 || name.length > 50)) return res.status(400).json({ success: false, message: 'Name must be 2 to 50 characters' });
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 200)) return res.status(400).json({ success: false, message: 'Bio can be up to 200 characters' });
    if (avatar !== undefined && avatar !== '' && !validAvatar(avatar)) return res.status(400).json({ success: false, message: 'Avatar must be an https image URL' });
    if (color !== undefined && !HEX_COLOR.test(color)) return res.status(400).json({ success: false, message: 'Color must look like #aabbcc' });

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (name) user.name = name;
    if (bio !== undefined) user.bio = bio;
    if (avatar) user.avatar = avatar;
    if (color) user.color = color;

    await user.save();

    res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        bio: user.bio,
        color: user.color
      }
    });
  } catch (err) {
    next(err);
  }
};
