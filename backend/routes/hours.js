const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const auth = require('../middleware/auth');
const router = express.Router();

// Get all hours for user
router.get('/', auth, (req, res) => {
  try {
    const hours = db.prepare('SELECT * FROM hour_entries WHERE user_id = ? ORDER BY date DESC').all(req.user.id);
    res.json(hours);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Create hour entry
router.post('/', auth, (req, res) => {
  const { date, type, duration_minutes, notes } = req.body;
  const user_id = req.user.id;

  try {
    // Check tier limits
    const user = db.prepare('SELECT tier FROM users WHERE id = ?').get(user_id);
    if (user.tier === 'free') {
      const count = db.prepare('SELECT COUNT(*) as count FROM hour_entries WHERE user_id = ?').get(user_id);
      if (count.count >= 10) {
        return res.status(403).json({ error: 'Free tier limit reached (10 entries). Please upgrade to log more hours.' });
      }
    }

    const id = uuidv4();
    db.prepare('INSERT INTO hour_entries (id, user_id, date, type, duration_minutes, notes) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      user_id,
      date,
      type,
      duration_minutes,
      notes
    );

    const entry = db.prepare('SELECT * FROM hour_entries WHERE id = ?').get(id);
    res.status(201).json(entry);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Update hour entry
router.patch('/:id', auth, (req, res) => {
  const { date, type, duration_minutes, notes } = req.body;
  const { id } = req.params;

  try {
    const entry = db.prepare('SELECT * FROM hour_entries WHERE id = ? AND user_id = ?').get(id, req.user.id);
    if (!entry) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    db.prepare(`
      UPDATE hour_entries 
      SET date = COALESCE(?, date), 
          type = COALESCE(?, type), 
          duration_minutes = COALESCE(?, duration_minutes), 
          notes = COALESCE(?, notes) 
      WHERE id = ?
    `).run(date, type, duration_minutes, notes, id);

    const updatedEntry = db.prepare('SELECT * FROM hour_entries WHERE id = ?').get(id);
    res.json(updatedEntry);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete hour entry
router.delete('/:id', auth, (req, res) => {
  try {
    const result = db.prepare('DELETE FROM hour_entries WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    res.json({ message: 'Entry deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
