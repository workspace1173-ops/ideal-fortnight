const express = require('express');
const db = require('../db');
const auth = require('../middleware/auth');
const router = express.Router();

router.get('/stats', auth, (req, res) => {
  const user_id = req.user.id;

  try {
    // 1. Total hours by type
    const typeStats = db.prepare(`
      SELECT type, SUM(duration_minutes) as total_minutes 
      FROM hours 
      WHERE user_id = ? 
      GROUP BY type
    `).all(user_id);

    // 2. Progress toward 3,000 hours (total)
    const totalMinutes = db.prepare('SELECT SUM(duration_minutes) as total FROM hours WHERE user_id = ?').get(user_id).total || 0;
    
    // 3. Progress toward 1,500 hours (direct)
    const directMinutes = db.prepare("SELECT SUM(duration_minutes) as total FROM hours WHERE user_id = ? AND type = 'direct'").get(user_id).total || 0;

    // 4. Weekly goal progress
    const activeGoal = db.prepare('SELECT weekly_goal_minutes FROM goals WHERE user_id = ? AND active = 1 LIMIT 1').get(user_id);
    
    // Calculate current week's minutes
    const startOfWeek = new Date();
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay()); // Sunday
    
    const weekMinutes = db.prepare(`
      SELECT SUM(duration_minutes) as total 
      FROM hours 
      WHERE user_id = ? AND date >= ?
    `).get(user_id, startOfWeek.toISOString().split('T')[0]).total || 0;

    res.json({
      type_breakdown: typeStats,
      total_hours: totalMinutes / 60,
      direct_hours: directMinutes / 60,
      licensure_progress: {
        total: Math.min((totalMinutes / 60) / 3000, 1),
        direct: Math.min((directMinutes / 60) / 1500, 1)
      },
      weekly_goal: {
        target_minutes: activeGoal ? activeGoal.weekly_goal_minutes : 0,
        current_minutes: weekMinutes,
        percent: activeGoal ? Math.min(weekMinutes / activeGoal.weekly_goal_minutes, 1) : 0
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
