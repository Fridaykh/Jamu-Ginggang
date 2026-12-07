const { loadMenu } = require('./_lib/menuLoader');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const menu = await loadMenu();
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json(menu);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load menu' });
  }
};
