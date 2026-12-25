import { loadConfig, openDatabase } from './storage.js';

const config = loadConfig();
const database = openDatabase(config.dataDir);
database.close();
