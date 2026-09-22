import express from 'express';
import { LocalStorageMigrationService } from '../migration/migrateLocalStorage.js';

const router = express.Router();

router.post('/import', async (req, res) => {
  try {
    const report = await LocalStorageMigrationService.migratePayload(req.body);
    res.json({ success: true, data: report });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

export default router;
