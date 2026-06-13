const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const auth = require('../middleware/auth');
const router = express.Router();

// Get all hours for user (paginated and filterable)
router.get('/', auth, (req, res) => {
  const user_id = req.user.id;
  const { type, start_date, end_date, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  try {
    let query = 'SELECT * FROM hours WHERE user_id = ?';
    const params = [user_id];

    if (type) {
      query += ' AND type = ?';
      params.push(type);
    }

    if (start_date) {
      query += ' AND date >= ?';
      params.push(start_date);
    }

    if (end_date) {
      query += ' AND date <= ?';
      params.push(end_date);
    }

    query += ' ORDER BY date DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const hours = db.prepare(query).all(...params);
    
    // Get total count for pagination
    let countQuery = 'SELECT COUNT(*) as total FROM hours WHERE user_id = ?';
    const countParams = [user_id];
    if (type) { countQuery += ' AND type = ?'; countParams.push(type); }
    if (start_date) { countQuery += ' AND date >= ?'; countParams.push(start_date); }
    if (end_date) { countQuery += ' AND date <= ?'; countParams.push(end_date); }
    
    const total = db.prepare(countQuery).get(...countParams).total;

    res.json({
      data: hours,
      meta: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Create hour entry
router.post('/', auth, (req, res) => {
  const { date, type, duration_minutes, notes } = req.body;
  const user_id = req.user.id;

  if (!date || !type || !duration_minutes) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    // Check tier limits
    const user = db.prepare('SELECT tier FROM users WHERE id = ?').get(user_id);
    if (user.tier === 'free') {
      const count = db.prepare('SELECT COUNT(*) as count FROM hours WHERE user_id = ?').get(user_id);
      if (count.count >= 10) {
        return res.status(403).json({ error: 'Free tier limit reached (10 entries). Please upgrade to log more hours.' });
      }
    }

    const id = uuidv4();
    db.prepare('INSERT INTO hours (id, user_id, date, type, duration_minutes, notes) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      user_id,
      date,
      type,
      duration_minutes,
      notes
    );

    const entry = db.prepare('SELECT * FROM hours WHERE id = ?').get(id);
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
    const entry = db.prepare('SELECT * FROM hours WHERE id = ? AND user_id = ?').get(id, req.user.id);
    if (!entry) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    db.prepare(`
      UPDATE hours 
      SET date = COALESCE(?, date), 
          type = COALESCE(?, type), 
          duration_minutes = COALESCE(?, duration_minutes), 
          notes = COALESCE(?, notes) 
      WHERE id = ?
    `).run(date, type, duration_minutes, notes, id);

    const updatedEntry = db.prepare('SELECT * FROM hours WHERE id = ?').get(id);
    res.json(updatedEntry);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete hour entry
router.delete('/:id', auth, (req, res) => {
  try {
    const result = db.prepare('DELETE FROM hours WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    res.json({ message: 'Entry deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
