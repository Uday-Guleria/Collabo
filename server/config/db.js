import mongoose from 'mongoose';
import { config } from './env.js';

export const connectDB = async () => {
  try {
    const conn = await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: true
    });
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    throw new Error(
      `Could not connect to MongoDB at the configured MONGODB_URI (${err.message}). ` +
        'Start one with "docker compose up -d" or point MONGODB_URI at MongoDB Atlas.'
    );
  }
};

export default connectDB;
