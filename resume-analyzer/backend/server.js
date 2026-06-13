const express = require('express');
const cors = require('cors');
const multer = require('multer');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// DeepSeek API Configuration
const DEEPSEEK_API_KEY = 'sk-a8c04ec576b741dab156499defcd279f';
const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// File upload configuration
const storage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'frontend', 'uploads'),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 PDF 和 Word 文档格式'), false);
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// Helper: Call DeepSeek API
async function callDeepSeek(messages, temperature = 0.7, maxTokens = 4000) {
  try {
    const response = await axios.post(DEEPSEEK_API_URL, {
      model: 'deepseek-chat',
      messages,
      temperature,
      max_tokens: maxTokens,
    }, {
      headers: {
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
        'Content-Type': 'application/json',
      },
      timeout: 60000,
    });
    return response.data.choices[0].message.content;
  } catch (error) {
    console.error('DeepSeek API Error:', error.response?.data || error.message);
    throw new Error('AI 服务调用失败，请稍后重试');
  }
}

// Helper: Extract text from PDF
async function extractTextFromPDF(filePath) {
  try {
    const pdfParse = require('pdf-parse');
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  } catch (error) {
    console.error('PDF Parse Error:', error);
    throw new Error('PDF 解析失败，请确保文件格式正确');
  }
}

// Helper: Extract text from Word
async function extractTextFromWord(filePath) {
  try {
    const mammoth = require('mammoth');
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  } catch (error) {
    console.error('Word Parse Error:', error);
    throw new Error('Word 文档解析失败，请确保文件格式正确');
  }
}

// ============================================================
// API Route 1: Upload and Analyze Resume
// ============================================================
app.post('/api/analyze-resume', upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请上传简历文件' });
    }

    const filePath = req.file.path;
    const mimetype = req.file.mimetype;
    let resumeText = '';

    // Extract text based on file type
    if (mimetype === 'application/pdf') {
      resumeText = await extractTextFromPDF(filePath);
    } else {
      resumeText = await extractTextFromWord(filePath);
    }

    if (!resumeText || resumeText.trim().length < 50) {
      return res.status(400).json({ error: '无法从简历中提取有效内容，请确保简历包含足够文字信息' });
    }

    // Call DeepSeek to analyze
    const analysisPrompt = `你是一位资深的HR专家和简历优化顾问。请仔细分析以下简历内容，并提供专业的完善建议。

简历内容：
${resumeText.substring(0, 6000)}

请从以下几个维度进行详细分析，并给出具体可操作的优化建议：

1. **整体评估**：简历的整体印象和竞争力评分（满分100分）
2. **结构优化**：简历结构、排版和逻辑流程的改进建议
3. **内容强化**：工作经历、项目经验、技能描述的优化方向
4. **亮点挖掘**：如何更好地突出个人优势和成就
5. **关键词优化**：针对ATS系统（申请追踪系统）的关键词建议
6. **具体修改示例**：提供2-3段具体的改写示例

请以结构化的JSON格式返回结果，格式如下：
{
  "score": 85,
  "overall": "整体评估内容...",
  "structure": ["建议1", "建议2", ...],
  "content": ["建议1", "建议2", ...],
  "highlights": ["建议1", "建议2", ...],
  "keywords": ["关键词1", "关键词2", ...],
  "rewrite_examples": [{"original": "...", "improved": "..."}]
}`;

    const analysis = await callDeepSeek([
      { role: 'system', content: '你是一位专业的HR和简历优化专家。请始终返回有效的JSON格式数据。' },
      { role: 'user', content: analysisPrompt }
    ], 0.3, 4000);

    // Try to parse JSON from response
    let analysisResult;
    try {
      // Extract JSON from possible markdown code blocks
      const jsonMatch = analysis.match(/```json\s*([\s\S]*?)\s*```/) || 
                        analysis.match(/```\s*([\s\S]*?)\s*```/) ||
                        [null, analysis];
      analysisResult = JSON.parse(jsonMatch[1].trim());
    } catch (e) {
      // Fallback: return raw text
      analysisResult = {
        score: 0,
        overall: analysis,
        structure: [],
        content: [],
        highlights: [],
        keywords: [],
        rewrite_examples: []
      };
    }

    // Clean up uploaded file
    try {
      fs.unlinkSync(filePath);
    } catch (e) {
      // ignore cleanup errors
    }

    res.json({
      success: true,
      data: analysisResult,
      resumeText
    });

  } catch (error) {
    console.error('Analyze Resume Error:', error);
    // Clean up file on error
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({ error: error.message || '简历分析失败' });
  }
});

// ============================================================
// API Route 2: Generate Questions Based on Career Direction
// ============================================================
app.post('/api/generate-questions', async (req, res) => {
  try {
    const { careerDirection } = req.body;

    if (!careerDirection || careerDirection.trim().length < 2) {
      return res.status(400).json({ error: '请提供您感兴趣的职业方向' });
    }

    const questionPrompt = `你是一位资深的职业规划师。用户希望从事"${careerDirection}"方向的工作，需要你生成一系列面试式问题，帮助收集信息以生成一份专业的简历。

请生成8-12个问题，涵盖以下方面：
1. 教育背景（学历、专业、毕业时间）
2. 技能掌握（编程语言、工具、软技能）
3. 项目经验（项目描述、技术栈、个人贡献）
4. 实习/工作经历（公司、职位、职责、成就）
5. 证书与奖项
6. 个人优势与职业目标

每个问题应该引导用户提供具体、量化的信息（而非简单的"是/否"回答）。

请以JSON格式返回：
{
  "career_direction": "${careerDirection}",
  "questions": [
    {
      "id": 1,
      "category": "教育背景",
      "question": "你的问题内容...",
      "hint": "回答提示..."
    }
  ]
}`;

    const result = await callDeepSeek([
      { role: 'system', content: '你是一位专业的职业规划师，擅长设计引导性问题帮助求职者梳理经历。请返回有效的JSON格式。' },
      { role: 'user', content: questionPrompt }
    ], 0.5, 3000);

    let questionResult;
    try {
      const jsonMatch = result.match(/```json\s*([\s\S]*?)\s*```/) ||
                        result.match(/```\s*([\s\S]*?)\s*```/) ||
                        [null, result];
      questionResult = JSON.parse(jsonMatch[1].trim());
    } catch (e) {
      questionResult = { career_direction: careerDirection, questions: [], raw: result };
    }

    res.json({
      success: true,
      data: questionResult
    });

  } catch (error) {
    console.error('Generate Questions Error:', error);
    res.status(500).json({ error: error.message || '问题生成失败' });
  }
});

// ============================================================
// API Route 3: Generate Resume from Answers
// ============================================================
app.post('/api/generate-resume', async (req, res) => {
  try {
    const { careerDirection, answers } = req.body;

    if (!answers || answers.length === 0) {
      return res.status(400).json({ error: '请提供您的回答内容' });
    }

    const answerText = answers.map((a, i) => 
      `Q${i + 1}: ${a.question}\nA${i + 1}: ${a.answer}`
    ).join('\n\n');

    const resumePrompt = `你是一位专业的简历撰写专家。请根据用户对以下问题的回答，生成一份专业、完整的简历。

职业方向：${careerDirection}

用户回答：
${answerText}

请生成一份结构清晰、内容充实、符合行业标准的简历。简历应包含以下部分：

1. **个人信息**：姓名（如未提供，使用"[您的姓名]"作为占位符）、联系方式（邮箱、电话占位符）、求职意向
2. **个人简介**：2-3句话的专业简介，突出核心竞争力
3. **教育背景**：学校、专业、学历、时间
4. **专业技能**：按类别组织的技能列表
5. **项目经历**：2-3个核心项目，使用STAR法则描述
6. **工作/实习经历**：公司、职位、时间、职责与成就
7. **证书与荣誉**
8. **自我评价**

格式要求：
- 使用Markdown格式
- 每段经历使用量化的成果描述
- 使用行业关键词增加ATS友好度
- 整体风格专业、简洁、有力

请同时返回一段"简历优化建议"，指出这份简历可以进一步改进的地方。`;

    const result = await callDeepSeek([
      { role: 'system', content: '你是一位专业的简历撰写专家，擅长制作ATS友好的专业简历。请使用Markdown格式。' },
      { role: 'user', content: resumePrompt }
    ], 0.5, 4000);

    res.json({
      success: true,
      data: {
        resume: result,
        career_direction: careerDirection
      }
    });

  } catch (error) {
    console.error('Generate Resume Error:', error);
    res.status(500).json({ error: error.message || '简历生成失败' });
  }
});

// ============================================================
// Company Knowledge Base — loaded from JSON file (updated daily)
let COMPANY_DB = {};
let COMPANY_DB_UPDATED = '';
try {
  const dbPath = path.join(__dirname, 'company_db.json');
  if (fs.existsSync(dbPath)) {
    const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    COMPANY_DB = db.companies || {};
    COMPANY_DB_UPDATED = db.updated_at || '';
    console.log('📋 公司数据库已加载：' + Object.keys(COMPANY_DB).length + ' 家公司，更新于 ' + COMPANY_DB_UPDATED);
  }
} catch (e) {
  console.error('Failed to load company_db.json:', e.message);
}

function reloadCompanyDB() {
  try {
    const dbPath = path.join(__dirname, 'company_db.json');
    if (fs.existsSync(dbPath)) {
      const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      COMPANY_DB = db.companies || {};
      COMPANY_DB_UPDATED = db.updated_at || '';
      console.log('📋 公司数据库已刷新：' + Object.keys(COMPANY_DB).length + ' 家公司');
    }
  } catch (e) { console.error('Reload failed:', e.message); }
}


// Helper: Find company in knowledge base
function findCompany(name) {
  if (!name) return null;
  const key = name.trim();
  if (COMPANY_DB[key]) return { ...COMPANY_DB[key], name: key };
  // Search by aliases
  for (const [cname, info] of Object.entries(COMPANY_DB)) {
    if (info.aliases.some(a => key.includes(a) || a.includes(key))) {
      return { ...info, name: cname };
    }
  }
  return null;
}

// Helper: Build targeted BOSS直聘 link — company + specific job title + filters
// BOSS直聘 URL参数:
//   experience: 101=应届生, 102=1年以内, 103=1-3年, 104=3-5年, 105=5-10年, 106=10年以上
//   degree: 202=大专, 203=本科, 204=硕士, 205=博士
//   scale: 306=10000人以上(大厂), 305=1000-9999人
function buildBossLink(company, jobTitle, recruitmentType) {
  const query = encodeURIComponent(`${company} ${jobTitle}`);
  let params = `query=${query}&city=100010000`;
  // Add experience filter
  if (recruitmentType === '校招') {
    params += '&experience=101';  // 应届生
  }
  return `https://www.zhipin.com/web/geek/job?${params}`;
}

// Static cache of verified BOSS直聘 job_detail links (found via search engine indexing)
const BOSS_JOB_CACHE = {
  '字节跳动': {
    '前端开发工程师': [
      { url: 'https://www.zhipin.com/job_detail/5e848698283e56b703J92Ni1GFJS.html', type: '校招' },
    ],
    '后端开发工程师': [],
  },
  'BOSS直聘': {
    '前端开发工程师': [
      { url: 'https://www.zhipin.com/job_detail/619ac32ce1e2958203N-3t-_F1JZ.html', type: '校招' },
    ],
  },
};

// Helper: Try to find a cached real job_detail link
function findCachedJobLink(company, jobTitle, recruitmentType) {
  const companyCache = BOSS_JOB_CACHE[company];
  if (!companyCache) return null;
  
  // Try exact match first
  for (const [role, links] of Object.entries(companyCache)) {
    if (jobTitle.includes(role) || role.includes(jobTitle)) {
      const match = links.find(l => l.type === recruitmentType) || links[0];
      if (match) return match.url;
    }
  }
  return null;
}

// ============================================================
// Web Search Enrichment — 联网搜索补充真实岗位
// ============================================================
function bingSearch(query) {
  return new Promise((resolve) => {
    const https = require('https');
    const q = encodeURIComponent(query);
    https.get({
      hostname: 'cn.bing.com',
      path: '/search?q=' + q + '&count=10&cc=cn&setlang=zh-hans&mkt=zh-CN',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.3',
        'Cookie': 'SRCHHPGUSR=SRCHLANG=zh-Hans; MUID=123; _EDGE_S=m'
      },
      timeout: 7000
    }, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => {
        const results = [];
        // Try multiple parsing strategies
        const citeRegex = /<cite>([^<]+)<\/cite>/g;
        const snippetRegex = /<p class="b_lineclamp[^"]*">([^<]+)<\/p>/g;
        const cites = [...data.matchAll(citeRegex)].map(m => m[1].trim());
        const snippets = [...data.matchAll(snippetRegex)].map(m => m[1].trim());
        
        // Also extract href links from result blocks
        const linkRegex = /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*h="[^"]*"[^>]*>/gi;
        const links = [...data.matchAll(linkRegex)].map(m => m[1]);
        
        for (let i = 0; i < Math.min(cites.length, links.length, 10); i++) {
          if (links[i] && !links[i].includes('bing.com') && !links[i].includes('microsoft.com')) {
            results.push({
              title: cites[i] || '未知来源',
              url: links[i],
              snippet: snippets[i] || ''
            });
          }
        }
        resolve(results);
      });
    }).on('timeout', () => resolve([])).on('error', () => resolve([]));
  });
}

async function enrichWithWebSearch(jobResult, contextText) {
  const terms = [];
  const roleMatch = contextText.match(/(前端|后端|Java|Python|算法|数据|产品|运营|测试|客户端|Android|iOS|游戏|安全|嵌入式|AI|设计|市场)/g);
  if (roleMatch) terms.push(...new Set(roleMatch));
  const isCampus = /校招|应届|实习|2026|2027届/.test(contextText);
  const typeTerm = isCampus ? '校招' : '社招';
  
  const seenUrls = new Set(jobResult.jobs.map(j => j.official_careers_url).filter(Boolean));
  let webCount = 0;
  
  if (terms.length === 0) return;
  const mainRole = terms[0];
  
  // Search across different company types (Chinese job market focused)
  const queries = [
    { q: `${mainRole}工程师 ${typeTerm} 2026`, source: '大厂' },
    { q: `${mainRole} 初创公司 招聘 ${typeTerm}`, source: '初创' },
    { q: `${mainRole} 独角兽 招聘 ${typeTerm}`, source: '独角兽' },
    { q: `${mainRole} 外企 中国 招聘 ${typeTerm}`, source: '外企' },
  ];
  
  for (const sq of queries) {
    if (webCount >= 15) break;
    try {
      const results = await bingSearch(sq.q);
      for (const r of results) {
        if (webCount >= 15) break;
        if (seenUrls.has(r.url)) continue;
        const isJobSite = /zhipin|lagou|liepin|51job|zhaopin|shixiseng|nowcoder|career|jobs?\.|campus|join/i.test(r.url);
        if (!isJobSite) continue;
        
        seenUrls.add(r.url);
        webCount++;
        
        const companyName = r.title.split(/[-—·|—\s]+/)[0]?.trim() || '未知公司';
        jobResult.jobs.push({
          title: r.title.substring(0, 50),
          match_reason: `🌐 联网搜索：${(r.snippet || '').substring(0, 80)}`,
          recruitment_type: isCampus ? '校招' : '社招',
          category: `🌐 联网发现·${isCampus ? '校招' : '社招'}`,
          company: companyName,
          company_type: sq.source,
          tier: 0, tier_label: '🌐 联网发现', ecosystem: null, social: null,
          is_big_company: false,
          boss_keyword: r.title,
          boss_link: `https://cn.bing.com/search?q=${encodeURIComponent(r.title + ' BOSS直聘')}`,
          boss_job_detail_url: r.url.includes('zhipin.com/job_detail') ? r.url : null,
          official_careers_url: r.url,
          campus_url: r.url,
          bilibili_search_url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(companyName)}`,
          verified: false,
          web_discovered: true,
        });
      }
    } catch (e) { /* skip failed searches */ }
  }
  
  if (webCount > 0) {
    jobResult.summary = (jobResult.summary || '') + `\n🔍 联网搜索补充了 ${webCount} 个实时岗位（涵盖大厂/初创/独角兽/外企）。`;
  }
}

// Supplement: add ALL company-role combos from knowledge base
function supplementJobsFromDB(jobResult, contextText) {
  const existingKeys = new Set(jobResult.jobs.map(j => `${j.company}|||${j.title.replace('（校招）','').replace('（社招）','')}`));
  const keywords = extractKeywords(contextText);
  const primaryKw = keywords[0] || '';
  const recType = contextText.includes('应届') || contextText.includes('校招') || contextText.includes('实习') ? '校招' : '社招';

  // Pass 1: exact role matches (high relevance)
  Object.entries(COMPANY_DB).forEach(([name, info]) => {
    if (jobResult.jobs.length >= 150) return;
    info.common_roles.forEach(role => {
      if (jobResult.jobs.length >= 150) return;
      const cleanRole = role;
      const key = `${name}|||${cleanRole}`;
      if (existingKeys.has(key)) return;
      
      const isMatch = keywords.some(kw => role.includes(kw) || kw.includes(role.substring(0, Math.min(4, role.length))));
      if (!isMatch) return;
      
      existingKeys.add(key);
      addSuppJob(jobResult, name, info, role, recType, true);
    });
  });

  // Pass 2: add remaining roles from matched companies (medium relevance, cap at 200)
  const matchedCompanies = new Set(jobResult.jobs.map(j => j.company));
  Object.entries(COMPANY_DB).forEach(([name, info]) => {
    if (jobResult.jobs.length >= 200) return;
    if (!matchedCompanies.has(name)) return;
    info.common_roles.forEach(role => {
      if (jobResult.jobs.length >= 200) return;
      const key = `${name}|||${role}`;
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      addSuppJob(jobResult, name, info, role, recType, false);
    });
  });

  // Pass 3: add ALL remaining companies with their best roles (exploration, cap at 250)
  Object.entries(COMPANY_DB).forEach(([name, info]) => {
    if (jobResult.jobs.length >= 250) return;
    if (matchedCompanies.has(name)) return;
    info.common_roles.slice(0, 3).forEach(role => {
      if (jobResult.jobs.length >= 250) return;
      const key = `${name}|||${role}`;
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      addSuppJob(jobResult, name, info, role, recType, false);
    });
  });

  // Re-sort: DeepSeek first → verified → priority → tier
  jobResult.jobs.sort((a, b) => {
    if ((a.recommended_by === 'deepseek') !== (b.recommended_by === 'deepseek')) return a.recommended_by === 'deepseek' ? -1 : 1;
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    if ((a._priority || 0) !== (b._priority || 0)) return (b._priority || 0) - (a._priority || 0);
    return (a.tier || 99) - (b.tier || 99);
  });
}

function addSuppJob(jobResult, name, info, role, recType, isHighPriority) {
  const category = `${info.tier_label.split('·')[0].trim() || '其他'}·${recType}`;
  jobResult.jobs.push({
    title: role + (recType === '校招' ? '（校招）' : ''),
    match_reason: isHighPriority 
      ? `${name} ${role}方向与您的职业意向高度相关，${info.tier_label}。`
      : `${name} 也有 ${role} 方向机会，${info.tier_label}，可关注官方渠道。`,
    recruitment_type: recType,
    category,
    company: name,
    company_type: info.type || '其他',
    tier: info.tier,
    tier_label: info.tier_label,
    ecosystem: info.ecosystem,
    social: info.social,
    is_big_company: info.tier > 0,
    boss_keyword: `${name} ${role}`,
    boss_link: buildBossLink(name, role, recType),
    boss_job_detail_url: null,
    official_careers_url: recType === '校招' ? (info.campus_url || info.careers_url) : info.careers_url,
    campus_url: info.campus_url,
    bilibili_search_url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(name + ' 公司介绍')}`,
    verified: true,
    recommended_by: 'knowledge_base',
    _priority: isHighPriority ? 2 : 1,
  });
}

function extractKeywords(text) {
  const roleKeywords = ['前端', '后端', 'Java', 'Python', 'Go', 'C++', '算法', '数据', '产品', '运营', '测试', 
    'Android', 'iOS', '客户端', '安全', '游戏', '设计', '市场', '人力', 'HR', '财务', '销售',
    '开发', '工程师', '架构', '运维', 'AI', '机器学习', '深度学习', 'NLP', 'CV', 'LLM',
    'React', 'Vue', 'Angular', 'Node', 'Spring', 'Docker', 'K8s', '云', '嵌入式'];
  return roleKeywords.filter(kw => text.includes(kw));
}
function buildCompanyPromptContext() {
  const entries = Object.entries(COMPANY_DB).map(([name, info]) => {
    const eco = info.ecosystem ? ` [${info.ecosystem}]` : '';
    return `- ${name}（${info.tier_label}${eco}）：招聘官网 ${info.careers_url}，校招 ${info.campus_url}，热门方向：${info.common_roles.join('、')}`;
  });
  return entries.join('\n');
}

// ============================================================
// API Route 4: Recommend Jobs (Enhanced with Knowledge Base)
// ============================================================
app.post('/api/recommend-jobs', async (req, res) => {
  try {
    const { resumeContent, careerDirection, skills } = req.body;

    const contextText = resumeContent || careerDirection || (skills || []).join(', ');
    
    if (!contextText || contextText.trim().length < 2) {
      return res.status(400).json({ error: '请提供简历内容或职业意向' });
    }

    const companyContext = buildCompanyPromptContext();

    const jobPrompt = `你是一位资深互联网招聘顾问，拥有各大公司最新招聘动态知识。

## 真实公司招聘数据库（已验证的官方招聘渠道）：
${companyContext}

## 用户信息：
${contextText.substring(0, 3000)}

## 任务：推荐10~15个最匹配的岗位（不要超过15个，否则响应会被截断导致JSON无效）。

### ⚠️ 核心原则（必须严格遵守）：

1. **先验证再推荐**：你推荐的每个岗位，必须是该公司确实有在招的方向。只能推荐上面"真实公司招聘数据库"中列出的公司，并选择其 common_roles 中列出的方向进行匹配。
2. **拒绝幻觉岗位**：不要编造不存在的岗位名称组合。比如"腾讯 游戏数值策划实习生"如果不在常见的招聘方向上，就不要推荐。
3. **匹配度优先**：只推荐与用户技能/经验有实质匹配的岗位，匹配理由要具体说明用户哪项技能/经历与岗位要求吻合。
4. **校招/社招判断**：根据用户背景合理判断 — 在读/应届/实习经验少的 → 校招；有1年以上正式工作经验的 → 社招。
5. **链接格式**：BOSS直聘链接必须用公司全名+具体岗位名精确搜索。

### 返回 JSON 格式：
{
  "summary": "整体推荐说明，说明推荐逻辑（基于哪些用户特征匹配），并提示用户可在BOSS直聘上搜索具体职位查看实时HC",
  "disclaimer": "⚠️ 岗位推荐基于AI对招聘市场的分析，具体HC和JD请以BOSS直聘或公司官网实时信息为准",
  "jobs": [
    {
      "title": "具体岗位名称（如：Java后端开发工程师）",
      "match_reason": "具体匹配理由（提及用户简历中的具体技能或经历）",
      "recruitment_type": "校招",
      "company": "公司名称（必须是知识库中的公司）",
      "is_big_company": true,
      "boss_keyword": "公司名 岗位名",
      "boss_link": "",
      "official_careers_url": "",
      "campus_url": "",
      "bilibili_search_url": ""
    }
  ]
}

重要：
- match_reason 必须具体说明匹配原因
- is_big_company 严格参考数据库中的 is_big 字段
- boss_link 留空，后端会自动生成精确链接
- official_careers_url 和 campus_url 留空，后端自动从数据库填充`;

    const result = await callDeepSeek([
      { 
        role: 'system', 
        content: `你是资深互联网招聘顾问。从"真实公司招聘数据库"中挑选所有与用户方向相关的公司，为每家公司推荐其 common_roles 中匹配的岗位。覆盖不同类型的公司（大厂、独角兽、垂直名企、外企等）。每个推荐必须有匹配理由。尽可能多地输出，至少15个岗位。返回有效 JSON。` 
      },
      { role: 'user', content: jobPrompt }
    ], 0.2, 4000);

    // Debug
    console.log('DeepSeek raw (first 200):', result.substring(0, 200));

    let jobResult;
    try {
      // Try multiple JSON extraction strategies
      let jsonStr = null;
      const m1 = result.match(/```json\s*([\s\S]*?)\s*```/);
      const m2 = result.match(/```\s*([\s\S]*?)\s*```/);
      const m3 = result.match(/(\{[\s\S]*"jobs"[\s\S]*\})/);
      jsonStr = (m1 || m2 || m3 || [null, ''])[1].trim();
      
      if (!jsonStr || !jsonStr.startsWith('{')) {
        throw new Error('No valid JSON found in response');
      }
      jobResult = JSON.parse(jsonStr);
    } catch (e) {
      console.error('Job JSON parse error — falling back to KB-only:', e.message);
      // Don't show raw AI output — use a clean fallback
      jobResult = { 
        summary: '基于您的职业方向，从公司知识库中为您匹配了以下岗位。DeepSeek AI 推荐正在重新生成中...', 
        jobs: [], 
        disclaimer: '⚠️ AI推荐生成遇到问题，当前展示知识库匹配结果。请重新搜索获取AI推荐。' 
      };
    }

    // Post-process: enrich with knowledge base data & build proper links
    if (jobResult.jobs && Array.isArray(jobResult.jobs)) {
      jobResult.jobs = jobResult.jobs.map(job => {
        const company = findCompany(job.company);
        const jobTitle = job.title || '';
        const companyName = company ? company.name : (job.company || '知名企业');
        const recType = job.recruitment_type === '社招' ? '社招' : '校招';
        
        // Tier and ecosystem
        const tier = company ? company.tier : 0;
        const tierLabel = company ? company.tier_label : '';
        const ecosystem = company ? company.ecosystem : null;
        const companyType = company ? (company.type || '其他') : '其他';
        const social = company ? company.social : null;
        const verified = !!company;
        
        // Try to find a cached real job_detail link
        const cachedJobLink = company ? findCachedJobLink(company.name, jobTitle, recType) : null;
        
        // Build BOSS直聘 link with experience filter
        const bossLink = buildBossLink(companyName, jobTitle, recType);
        
        // Get official careers URL
        const officialUrl = company 
          ? (recType === '校招' ? (company.campus_url || company.careers_url) : company.careers_url)
          : (job.official_careers_url || '#');
        const campusUrl = company ? company.campus_url : '';
        
        // B站搜索
        const biliQuery = encodeURIComponent(`${companyName} 公司介绍`);
        const bilibiliUrl = `https://search.bilibili.com/all?keyword=${biliQuery}`;

        // Category for grouping
        let category = '';
        if (tier === 1 && recType === '校招') category = '🔥 一线大厂·校招';
        else if (tier === 1 && recType === '社招') category = '🔥 一线大厂·社招';
        else if (tier === 2 && recType === '校招') category = '🏢 二线大厂·校招';
        else if (tier === 2 && recType === '社招') category = '🏢 二线大厂·社招';
        else if (tier === 3 && recType === '校招') category = '📌 新锐大厂·校招';
        else if (tier === 3 && recType === '社招') category = '📌 新锐大厂·社招';
        else if (tier === 9 && recType === '校招') category = '🌍 国际大厂·校招';
        else if (tier === 9 && recType === '社招') category = '🌍 国际大厂·社招';
        else if (recType === '校招') category = '其他·校招';
        else category = '其他·社招';

        return {
          title: jobTitle || '未知岗位',
          match_reason: job.match_reason || '基于您的背景匹配',
          recruitment_type: recType,
          category,
          company: companyName,
          company_type: companyType,
          tier,
          tier_label: tierLabel,
          ecosystem,
          social,
          is_big_company: tier > 0,
          boss_keyword: `${companyName} ${jobTitle}`,
          boss_link: bossLink,
          boss_job_detail_url: cachedJobLink || null,
          official_careers_url: officialUrl,
          campus_url: campusUrl || officialUrl,
          bilibili_search_url: bilibiliUrl,
          verified,
          recommended_by: 'deepseek',
        };
      });

      // Sort: DeepSeek-recommended first, then verified, then by tier
      jobResult.jobs.sort((a, b) => {
        if ((a.recommended_by === 'deepseek') !== (b.recommended_by === 'deepseek')) return a.recommended_by === 'deepseek' ? -1 : 1;
        if (a.verified !== b.verified) return a.verified ? -1 : 1;
        return (a.tier || 99) - (b.tier || 99);
      });

      // Supplement: add missing company-role combos from knowledge base
      supplementJobsFromDB(jobResult, contextText);
      
      // Attempt web search enrichment (best-effort, non-blocking)
      enrichWithWebSearch(jobResult, contextText).catch(() => {});
    }

    // Ensure disclaimer
    if (!jobResult.disclaimer) {
      jobResult.disclaimer = '⚠️ 岗位推荐基于AI对招聘市场的分析，具体HC和JD请以BOSS直聘或公司官网实时信息为准';
    }

    res.json({
      success: true,
      data: jobResult
    });

  } catch (error) {
    console.error('Recommend Jobs Error:', error);
    res.status(500).json({ error: error.message || '岗位推荐失败' });
  }
});

// ============================================================
// API Route 5: Health Check
// ============================================================
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/db-status', (req, res) => {
  const counts = {};
  Object.values(COMPANY_DB).forEach(c => {
    counts[c.type] = (counts[c.type] || 0) + 1;
  });
  res.json({
    updated: COMPANY_DB_UPDATED,
    total_companies: Object.keys(COMPANY_DB).length,
    by_type: counts,
    total_roles: Object.values(COMPANY_DB).reduce((s, c) => s + (c.common_roles?.length || 0), 0),
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: '文件大小超过限制（最大10MB）' });
    }
    return res.status(400).json({ error: `文件上传错误: ${err.message}` });
  }
  console.error('Server Error:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 简历分析平台已启动: http://localhost:${PORT}`);
  console.log(`📋 DeepSeek API 已配置`);
  console.log(`📁 前端页面: http://localhost:${PORT}`);
});
