// Cloudflare entry point: runs the same Express app. Static files from public/ are served by Cloudflare itself.
import { httpServerHandler } from 'cloudflare:node';
import './server.js';

export default httpServerHandler({ port: 3000 });
