import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export const generateToken = (id) =>
  jwt.sign({ id }, config.jwtSecret, { expiresIn: config.jwtExpire });

export const verifyToken = (token) => jwt.verify(token, config.jwtSecret);
