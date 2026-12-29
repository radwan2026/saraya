import express from 'express';
import { fileURLToPath } from 'node:url';

const port = process.env.PORT || 4000;
express().use(express.static(fileURLToPath(new URL('.', import.meta.url)))).listen(port, () => console.log(`إشاراتي: http://localhost:${port}`));
