const { createClient } = require('@supabase/supabase-js');

// 从环境变量读取（后面在 Vercel 里配置）
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

module.exports = async (req, res) => {
  // 允许跨域（前端页面能调用）
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, email, userMessage } = req.body;

  // 查询余额
  if (action === 'balance') {
    const { data: user } = await supabase
      .from('user_tokens')
      .select('balance')
      .eq('email', email)
      .single();
    return res.json({ balance: user?.balance || 0 });
  }

  // 聊天（消耗1 Token）
  if (action === 'chat') {
    if (!userMessage || !email) {
      return res.status(400).json({ error: '缺少邮箱或消息' });
    }

    // 查余额
    const { data: user } = await supabase
      .from('user_tokens')
      .select('balance')
      .eq('email', email)
      .single();

    if (!user || user.balance < 1) {
      return res.status(402).json({ error: 'Token余额不足，请充值' });
    }

    // 扣 1 Token
    const newBalance = user.balance - 1;
    await supabase
      .from('user_tokens')
      .update({ balance: newBalance })
      .eq('email', email);

    // 记录交易
    await supabase
      .from('token_transactions')
      .insert({ user_email: email, amount: -1, reason: 'chat' });

    // 调用 DeepSeek API
    const aiResponse = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: userMessage }]
      })
    });

    const aiData = await aiResponse.json();
    const reply = aiData.choices?.[0]?.message?.content || 'AI出错了，请稍后再试';

    return res.json({
      success: true,
      remaining_balance: newBalance,
      reply: reply
    });
  }

  return res.status(400).json({ error: '未知操作' });
};