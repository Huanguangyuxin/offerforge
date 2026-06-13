/**
 * ResumeAI - Frontend Application Logic
 * Handles all user interactions, API calls, and dynamic rendering
 */

(function () {
  'use strict';

  // ============================================================
  // State
  // ============================================================
  const state = {
    currentTab: 'resume',
    currentMode: 'upload',
    uploadedFile: null,
    uploadedFileName: '',
    resumeText: '',
    selectedCareer: '',
    questions: [],
    generatedResume: '',
    currentGenStep: 1,
    allJobs: [],          // Cache all job results for filtering
    currentFilter: 'all', // Current active filter
  };

  // ============================================================
  // DOM References
  // ============================================================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ============================================================
  // Toast Notifications
  // ============================================================
  function showToast(message, type = 'info') {
    const container = $('#toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.remove();
      }
    }, 3000);
  }

  // ============================================================
  // Loading Overlay
  // ============================================================
  function showLoading(text = '正在处理中...') {
    const overlay = $('#loadingOverlay');
    const textEl = $('#loadingText');
    textEl.textContent = text;
    overlay.style.display = 'flex';
  }

  function hideLoading() {
    $('#loadingOverlay').style.display = 'none';
  }

  // ============================================================
  // Tab Navigation
  // ============================================================
  function initTabs() {
    const tabButtons = $$('.nav-tab');
    tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        switchTab(tab);
      });
    });
  }

  function switchTab(tab) {
    state.currentTab = tab;

    // Update tab buttons
    $$('.nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    // Update tab content
    $$('.tab-content').forEach(content => {
      content.classList.toggle('active', content.id === `tab-${tab}`);
    });
  }

  // ============================================================
  // Mode Switching (Upload / Generate)
  // ============================================================
  function initModeSelector() {
    const modeButtons = $$('.mode-btn');
    modeButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        switchMode(mode);
      });
    });
  }

  function switchMode(mode) {
    state.currentMode = mode;

    $$('.mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    $$('.mode-panel').forEach(panel => {
      const panelId = panel.id.replace('panel-', '');
      panel.classList.toggle('active', panelId === mode);
    });
  }

  // ============================================================
  // File Upload (Resume Analysis)
  // ============================================================
  function initFileUpload() {
    const uploadZone = $('#uploadZone');
    const fileInput = $('#fileInput');
    const btnSelect = $('#btnSelectFile');
    const btnRemove = $('#btnRemoveFile');

    // Click to select file
    uploadZone.addEventListener('click', (e) => {
      if (e.target !== btnSelect) {
        fileInput.click();
      }
    });

    btnSelect.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    // Drag and drop
    uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadZone.classList.add('drag-over');
    });

    uploadZone.addEventListener('dragleave', () => {
      uploadZone.classList.remove('drag-over');
    });

    uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadZone.classList.remove('drag-over');
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        handleFile(files[0]);
      }
    });

    // File input change
    fileInput.addEventListener('change', () => {
      if (fileInput.files.length > 0) {
        handleFile(fileInput.files[0]);
      }
    });

    // Remove file
    btnRemove.addEventListener('click', () => {
      resetUpload();
    });
  }

  function handleFile(file) {
    // Validate file type
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];

    if (!allowedTypes.includes(file.type)) {
      showToast('仅支持 PDF 和 Word 文档格式', 'error');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showToast('文件大小不能超过 10MB', 'error');
      return;
    }

    state.uploadedFile = file;
    state.uploadedFileName = file.name;

    // Show file info
    const sizeStr = file.size < 1024 * 1024
      ? `${(file.size / 1024).toFixed(1)} KB`
      : `${(file.size / 1024 / 1024).toFixed(1)} MB`;

    $('#fileName').textContent = file.name;
    $('#fileSize').textContent = sizeStr;

    $('#uploadZone').style.display = 'none';
    $('#fileInfo').style.display = 'flex';

    // Auto-analyze
    analyzeResume();
  }

  function resetUpload() {
    state.uploadedFile = null;
    state.uploadedFileName = '';
    state.resumeText = '';

    $('#fileInput').value = '';
    $('#uploadZone').style.display = '';
    $('#fileInfo').style.display = 'none';
    $('#uploadProgress').style.display = 'none';
    $('#analysisResults').style.display = 'none';
    const recommendAction = $('#uploadRecommendAction');
    if (recommendAction) recommendAction.style.display = 'none';
  }

  // ============================================================
  // Upload Progress Simulation
  // ============================================================
  function simulateProgress(callback) {
    const progressBar = $('#uploadProgress');
    const progressFill = progressBar.querySelector('.progress-fill');
    const progressText = $('#progressText');

    $('#uploadZone').style.display = 'none';
    progressBar.style.display = 'block';

    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 15;
      if (progress > 90) {
        progress = 90;
        clearInterval(interval);
      }
      progressFill.style.width = `${progress}%`;
    }, 200);

    return {
      complete: () => {
        clearInterval(interval);
        progressFill.style.width = '100%';
        setTimeout(() => {
          progressBar.style.display = 'none';
          if (callback) callback();
        }, 500);
      },
      fail: () => {
        clearInterval(interval);
        progressBar.style.display = 'none';
        $('#uploadZone').style.display = '';
      }
    };
  }

  // ============================================================
  // API: Analyze Resume
  // ============================================================
  async function analyzeResume() {
    if (!state.uploadedFile) return;

    const progress = simulateProgress(() => {
      // on complete
    });

    showLoading('正在使用 AI 分析简历...');

    try {
      const formData = new FormData();
      formData.append('resume', state.uploadedFile);

      const response = await fetch('/api/analyze-resume', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || '分析失败');
      }

      if (result.data && result.resumeText) {
        state.resumeText = result.resumeText;
      }

      renderAnalysis(result.data);
      progress.complete();
      showToast('简历分析完成！', 'success');

    } catch (error) {
      progress.fail();
      showToast(error.message || '简历分析失败，请重试', 'error');
      console.error('Analysis error:', error);
    } finally {
      hideLoading();
    }
  }

  // ============================================================
  // Render Analysis Results
  // ============================================================
  function renderAnalysis(data) {
    const results = $('#analysisResults');
    results.style.display = 'flex';

    // Score
    const score = data.score || 0;
    $('#scoreNumber').textContent = score;
    $('#scoreOverall').textContent = data.overall || '';

    // Animate score circle
    setTimeout(() => {
      const circle = $('#scoreCircle');
      const circumference = 2 * Math.PI * 54; // r=54
      const offset = circumference - (score / 100) * circumference;
      circle.style.strokeDashoffset = offset;
      circle.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(0.16, 1, 0.3, 1)';
    }, 300);

    // Detail cards
    const detailGrid = $('#detailGrid');
    detailGrid.innerHTML = '';

    const sections = [
      { key: 'structure', title: '📐 结构优化', data: data.structure },
      { key: 'content', title: '📝 内容强化', data: data.content },
      { key: 'highlights', title: '💡 亮点挖掘', data: data.highlights },
      { key: 'keywords', title: '🔑 关键词建议', data: data.keywords, isTags: true },
    ];

    sections.forEach(section => {
      const card = document.createElement('div');
      card.className = 'detail-card';

      const title = document.createElement('h4');
      title.textContent = section.title;
      card.appendChild(title);

      if (section.data && section.data.length > 0) {
        if (section.isTags) {
          const tagsContainer = document.createElement('div');
          section.data.forEach(keyword => {
            const tag = document.createElement('span');
            tag.className = 'keyword-tag';
            tag.textContent = keyword;
            tagsContainer.appendChild(tag);
          });
          card.appendChild(tagsContainer);
        } else {
          const list = document.createElement('ul');
          section.data.forEach(item => {
            const li = document.createElement('li');
            li.textContent = item;
            list.appendChild(li);
          });
          card.appendChild(list);
        }
      }

      detailGrid.appendChild(card);
    });

    // Rewrite examples
    const rewriteSection = $('#rewriteSection');
    const rewriteExamples = $('#rewriteExamples');

    if (data.rewrite_examples && data.rewrite_examples.length > 0) {
      rewriteSection.style.display = '';
      rewriteExamples.innerHTML = '';

      data.rewrite_examples.forEach(example => {
        const div = document.createElement('div');
        div.className = 'rewrite-example';

        div.innerHTML = `
          <div class="original">
            <div class="label">❌ 修改前</div>
            ${escapeHtml(example.original || '')}
          </div>
          <div class="improved">
            <div class="label">✅ 修改后</div>
            ${escapeHtml(example.improved || '')}
          </div>
        `;
        rewriteExamples.appendChild(div);
      });
    } else {
      rewriteSection.style.display = 'none';
    }

    // Show recommend jobs button
    const recommendAction = $('#uploadRecommendAction');
    if (recommendAction) {
      recommendAction.style.display = '';
    }

    // Smooth scroll to results
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ============================================================
  // Career Tags Selection
  // ============================================================
  function initCareerTags() {
    const tags = $$('.career-tag');
    const customInput = $('#customCareer');

    tags.forEach(tag => {
      tag.addEventListener('click', () => {
        tags.forEach(t => t.classList.remove('selected'));
        tag.classList.add('selected');
        state.selectedCareer = tag.dataset.career;
        customInput.value = '';
      });
    });

    customInput.addEventListener('input', () => {
      if (customInput.value.trim()) {
        tags.forEach(t => t.classList.remove('selected'));
        state.selectedCareer = customInput.value.trim();
      }
    });
  }

  // ============================================================
  // Start Questions Generation
  // ============================================================
  function initStartQuestions() {
    $('#btnStartQuestions').addEventListener('click', async () => {
      const customInput = $('#customCareer').value.trim();
      const career = state.selectedCareer || customInput;

      if (!career) {
        showToast('请选择或输入职业方向', 'error');
        return;
      }

      state.selectedCareer = career;
      showLoading('AI 正在为您生成问题...');

      try {
        const response = await fetch('/api/generate-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ careerDirection: career }),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || '生成问题失败');
        }

        state.questions = result.data.questions || [];
        renderQuestions();
        goToGenStep(2);
        showToast(`已生成 ${state.questions.length} 个问题`, 'success');

      } catch (error) {
        showToast(error.message || '生成问题失败', 'error');
        console.error('Generate questions error:', error);
      } finally {
        hideLoading();
      }
    });
  }

  function renderQuestions() {
    const container = $('#questionsList');
    container.innerHTML = '';

    if (state.questions.length === 0) {
      container.innerHTML = '<p style="color: var(--text-muted); text-align: center;">暂无问题，请重试</p>';
      return;
    }

    state.questions.forEach((q, index) => {
      const div = document.createElement('div');
      div.className = 'question-item';

      div.innerHTML = `
        <div class="question-header">
          <span class="question-number">${index + 1}</span>
          <span class="question-category">${escapeHtml(q.category || '综合')}</span>
        </div>
        <div class="question-text">${escapeHtml(q.question || '')}</div>
        ${q.hint ? `<div class="question-hint">💡 ${escapeHtml(q.hint)}</div>` : ''}
        <textarea 
          placeholder="请输入您的回答..." 
          data-question-id="${q.id || index}"
          data-question="${escapeHtml(q.question || '')}"
          rows="3"
        ></textarea>
      `;

      container.appendChild(div);
    });

    setTimeout(() => {
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
  }

  // ============================================================
  // Generate Steps Navigation
  // ============================================================
  function goToGenStep(step) {
    state.currentGenStep = step;
    $$('.generate-step').forEach(el => {
      el.classList.toggle('active', el.id === `genStep${step}`);
    });

    if (step === 3 && state.generatedResume) {
      const resumeEl = $('#generatedResume');
      // Simple Markdown to HTML conversion
      resumeEl.innerHTML = simpleMarkdownToHTML(state.generatedResume);
    }
  }

  // ============================================================
  // Generate Resume from Answers
  // ============================================================
  function initGenerateResume() {
    $('#btnGenerateResume').addEventListener('click', async () => {
      const textareas = $$('#questionsList textarea');
      const answers = [];

      textareas.forEach(textarea => {
        const answer = textarea.value.trim();
        if (answer) {
          answers.push({
            question: textarea.dataset.question,
            answer: answer,
          });
        }
      });

      if (answers.length === 0) {
        showToast('请至少回答一个问题', 'error');
        return;
      }

      showLoading('AI 正在为您生成简历...');

      try {
        const response = await fetch('/api/generate-resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            careerDirection: state.selectedCareer,
            answers: answers,
          }),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || '生成简历失败');
        }

        state.generatedResume = result.data.resume || '';
        goToGenStep(3);
        showToast('简历生成成功！', 'success');

      } catch (error) {
        showToast(error.message || '生成简历失败', 'error');
        console.error('Generate resume error:', error);
      } finally {
        hideLoading();
      }
    });
  }

  // Back to step 1
  function initBackStep() {
    $('#btnBackToStep1').addEventListener('click', () => {
      goToGenStep(1);
    });
  }

  // Regenerate resume
  function initRegenerate() {
    $('#btnRegenerate').addEventListener('click', () => {
      goToGenStep(2);
    });
  }

  // Copy resume
  function initCopyResume() {
    $('#btnCopyResume').addEventListener('click', async () => {
      try {
        const text = state.generatedResume.replace(/\*\*/g, '').replace(/\*/g, '');
        await navigator.clipboard.writeText(text);
        showToast('简历已复制到剪贴板！', 'success');
      } catch (e) {
        // Fallback
        const textarea = document.createElement('textarea');
        textarea.value = state.generatedResume;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast('简历已复制到剪贴板！', 'success');
      }
    });
  }

  // ============================================================
  // Job Recommendations
  // ============================================================
  function initJobSearch() {
    $('#btnSearchJobs').addEventListener('click', async () => {
      const searchInput = $('#jobSearchInput').value.trim();
      const resumeInput = $('#jobResumeInput').value.trim();

      if (!searchInput && !resumeInput && !state.resumeText) {
        showToast('请输入职业意向或粘贴简历内容', 'error');
        return;
      }

      const payload = {};
      
      if (resumeInput) {
        // Sanitize: truncate to avoid huge payloads
        payload.resumeContent = resumeInput.substring(0, 3000);
      } else if (state.resumeText) {
        payload.resumeContent = state.resumeText.substring(0, 3000);
      }
      
      if (searchInput) {
        payload.careerDirection = searchInput.substring(0, 200);
      }

      showLoading('DeepSeek AI 正在为您智能匹配岗位...');

      try {
        const response = await fetch('/api/recommend-jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || '岗位推荐失败');
        }

        renderJobResults(result.data);
        showToast(`为您找到 ${result.data.jobs?.length || 0} 个推荐岗位`, 'success');
        // Reset filter to "全部"
        state.currentFilter = 'all';
        updateFilterChips();

      } catch (error) {
        showToast(error.message || '岗位推荐失败', 'error');
        console.error('Job search error:', error);
      } finally {
        hideLoading();
      }
    });
  }

  function renderJobResults(data) {
    const resultsContainer = $('#jobResults');
    resultsContainer.style.display = 'flex';

    // Cache all jobs
    state.allJobs = data.jobs || [];

    // Summary (cap at 500 chars to prevent raw AI output from flooding page)
    const summaryEl = $('#jobSummary');
    const rawSummary = data.summary || '基于您的背景，以下岗位可能适合您：';
    const safeSummary = rawSummary.length > 500 
      ? escapeHtml(rawSummary.substring(0, 500)) + '...' 
      : escapeHtml(rawSummary);
    let summaryHTML = safeSummary;
    if (data.disclaimer) {
      summaryHTML += `\n\n<span class="disclaimer-text">${escapeHtml(data.disclaimer)}</span>`;
    }
    summaryEl.innerHTML = summaryHTML.replace(/\n/g, '<br>');

    // Render with current filter
    renderFilteredJobs();

    // Scroll to results
    setTimeout(() => {
      resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
  }

  // Render jobs filtered by current filter
  function renderFilteredJobs() {
    const grid = $('#jobGrid');
    grid.innerHTML = '';

    // Apply filter
    let jobs = state.allJobs;
    if (state.currentFilter !== 'all') {
      jobs = jobs.filter(j => j.company_type === state.currentFilter);
    }

    // Cap rendering at 200 to avoid DOM overload
    const MAX_RENDER = 200;
    const totalCount = jobs.length;
    if (jobs.length > MAX_RENDER) {
      jobs = jobs.slice(0, MAX_RENDER);
    }

    // Update filter bar count hints
    updateFilterCounts();

    if (totalCount === 0) {
      grid.innerHTML = `
        <div class="glass-card" style="grid-column: 1/-1; text-align: center; padding: 48px;">
          <p style="color: var(--text-muted);">${state.currentFilter === 'all' ? '未找到匹配的岗位，请尝试调整搜索条件' : `没有"${state.currentFilter}"类型的岗位，请尝试其他筛选条件`}</p>
        </div>
      `;
    } else {
      if (totalCount > MAX_RENDER) {
        const note = document.createElement('div');
        note.className = 'glass-card';
        note.style.cssText = 'grid-column:1/-1;text-align:center;padding:14px 20px;font-size:0.85rem;color:var(--text-muted)';
        note.textContent = `📊 共 ${totalCount} 个匹配岗位，当前展示前 ${MAX_RENDER} 个。使用筛选器缩小范围。`;
        grid.appendChild(note);
      }

      // Group jobs by category
      const categories = {};
      jobs.forEach(job => {
        const cat = job.category || '其他推荐';
        if (!categories[cat]) categories[cat] = [];
        categories[cat].push(job);
      });

      // Render each category group
      Object.entries(categories).forEach(([category, catJobs]) => {
        // Category header
        const header = document.createElement('div');
        header.className = 'job-category-header';
        header.style.gridColumn = '1 / -1';
        const icon = category.includes('大厂') ? '🏢' : '🏗️';
        header.innerHTML = `<span class="category-label">${icon} ${escapeHtml(category)}</span><span class="category-count">${catJobs.length} 个岗位</span>`;
        grid.appendChild(header);

        // Job cards
        catJobs.forEach(job => {
          try {
          const card = document.createElement('div');
          card.className = 'job-card';

          const isSocial = job.recruitment_type === '社招';
          const verified = job.verified !== false;
          const hasJobDetail = !!job.boss_job_detail_url;
          const tierLabel = job.tier_label || '';
          const ecosystem = job.ecosystem || '';
          const social = job.social || null;
          const isDeepSeek = job.recommended_by === 'deepseek';

          // Primary link: use cached job_detail URL if available, otherwise filtered search
          const primaryLink = hasJobDetail 
            ? job.boss_job_detail_url 
            : job.boss_link;
          const primaryLinkText = hasJobDetail
            ? '🎯 直接查看此岗位（BOSS直聘）'
            : `🔍 在 BOSS 直聘搜索「${escapeHtml(job.company)} ${escapeHtml(job.title)}」`;
          const primaryLinkClass = hasJobDetail
            ? 'job-link job-link-direct'
            : 'job-link job-link-primary';

          card.innerHTML = `
            <div class="job-card-header">
              <h3>${escapeHtml(job.title || '未知岗位')}</h3>
              <div class="job-badges">
                ${isDeepSeek ? '<span class="badge badge-ai">🤖 DeepSeek 推荐</span>' : ''}
                ${tierLabel ? `<span class="badge badge-tier badge-tier-${job.tier}">${escapeHtml(tierLabel)}</span>` : ''}
                ${ecosystem ? `<span class="badge badge-eco">🔗 ${escapeHtml(ecosystem)}</span>` : ''}
                ${verified ? '<span class="badge badge-verified">✅ 已验证</span>' : ''}
                <span class="badge ${isSocial ? 'badge-social' : 'badge-campus'}">
                  ${isSocial ? '社招' : '校招'}
                </span>
              </div>
            </div>
            <div class="job-company">
              <strong>${escapeHtml(job.company || '知名企业')}</strong>
            </div>
            <div class="job-match">
              ${escapeHtml(job.match_reason || '基于您的背景推荐')}
            </div>
            <div class="job-links">
              <a href="${escapeHtml(primaryLink)}" target="_blank" rel="noopener" class="${primaryLinkClass}" title="${hasJobDetail ? '直接打开BOSS直聘岗位详情页' : '在BOSS直聘精确搜索该岗位'}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                ${primaryLinkText}
              </a>
              ${!hasJobDetail ? `
              <span class="job-link-hint">💡 点击上方链接在BOSS直聘查看该岗位的实时HC和JD详情</span>
              ` : ''}
              <a href="${escapeHtml(job.official_careers_url || '#')}" target="_blank" rel="noopener" class="job-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                ${job.recruitment_type === '校招' && job.campus_url && job.campus_url !== job.official_careers_url ? '公司校招官网' : '公司官方招聘网站'}
              </a>
              ${job.campus_url && job.campus_url !== job.official_careers_url && job.recruitment_type !== '校招' ? `
              <a href="${escapeHtml(job.campus_url)}" target="_blank" rel="noopener" class="job-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.1 2.7 2 6 2s6-.9 6-2v-5"/></svg>
                公司校招官网
              </a>` : ''}
              <a href="${escapeHtml(job.bilibili_search_url || '#')}" target="_blank" rel="noopener" class="job-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="14" height="14" rx="2"/></svg>
                B站了解「${escapeHtml(job.company || '')}」
              </a>
            </div>
            ${social ? buildSocialChannelsHTML(job.company, social) : ''}
          `;

          grid.appendChild(card);
          } catch (e) {
            console.error('Card render error for:', job.company, job.title, e);
          }
        });
      });
    }
  }

  // Filter chip handlers
  function initFilterBar() {
    const chips = $$('.filter-chip');
    chips.forEach(chip => {
      chip.addEventListener('click', () => {
        state.currentFilter = chip.dataset.filter;
        updateFilterChips();
        renderFilteredJobs();
      });
    });
  }

  function updateFilterChips() {
    $$('.filter-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.filter === state.currentFilter);
    });
  }

  function updateFilterCounts() {
    // Update chip text to show count
    const counts = {};
    counts['all'] = state.allJobs.length;
    state.allJobs.forEach(j => {
      const t = j.company_type || '其他';
      counts[t] = (counts[t] || 0) + 1;
    });

    $$('.filter-chip').forEach(chip => {
      const f = chip.dataset.filter;
      const count = counts[f] || 0;
      // Only show count for "all" and filters with > 0 results
      if (f === 'all') {
        chip.textContent = `全部 (${count})`;
      } else {
        chip.textContent = count > 0 ? `${chip.dataset.filter === '大厂' ? '🔥 ' : chip.dataset.filter === '独角兽' ? '🦄 ' : chip.dataset.filter === '外企' ? '🌍 ' : chip.dataset.filter === '国企' ? '🏛️ ' : chip.dataset.filter === '初创' ? '🚀 ' : '🏗️ '}${f} (${count})` : chip.textContent.split(' (')[0];
        chip.style.opacity = count > 0 ? '1' : '0.4';
      }
    });
  }

  // ============================================================
  // Utility Functions
  // ============================================================
  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function simpleMarkdownToHTML(markdown) {
    if (!markdown) return '';

    let html = escapeHtml(markdown);

    // Bold: **text**
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Headers
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');

    // Horizontal rules
    html = html.replace(/^---$/gm, '<hr>');

    // List items
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');

    // Numbered lists
    html = html.replace(/^\d+\.\s+(.+)$/gm, '<li>$1</li>');

    // Line breaks
    html = html.replace(/\n\n/g, '<br><br>');
    html = html.replace(/\n/g, '<br>');

    return html;
  }

  // Build social channels info card
  function buildSocialChannelsHTML(companyName, social) {
    const items = [];
    if (social.wechat) items.push(`<span class="sc-item">💬 微信：${escapeHtml(social.wechat)}</span>`);
    if (social.xiaohongshu) items.push(`<span class="sc-item">📕 小红书：${escapeHtml(social.xiaohongshu)}</span>`);
    if (social.douyin) items.push(`<span class="sc-item">🎵 抖音：${escapeHtml(social.douyin)}</span>`);
    if (social.bilibili) items.push(`<span class="sc-item">🎬 B站：${escapeHtml(social.bilibili)}</span>`);
    if (social.maimai) items.push(`<span class="sc-item">🤝 脉脉：${escapeHtml(social.maimai)}</span>`);
    if (items.length === 0) return '';
    
    return `
      <div class="social-channels">
        <div class="sc-title">📌 ${escapeHtml(companyName)} 招聘信息渠道</div>
        <div class="sc-grid">${items.join('')}</div>
      </div>`;
  }

  // ============================================================
  // Resume → Job Navigation
  // ============================================================
  function navigateToJobRecommendation(resumeText) {
    if (!resumeText) {
      showToast('暂无简历内容可用于推荐', 'error');
      return;
    }

    // Fill the resume textarea in the jobs tab
    const jobResumeInput = $('#jobResumeInput');
    const jobSearchInput = $('#jobSearchInput');
    
    // Truncate if too long
    const truncated = resumeText.length > 4000 
      ? resumeText.substring(0, 4000) + '...' 
      : resumeText;
    
    jobResumeInput.value = truncated;
    jobSearchInput.value = '';

    // Switch to jobs tab
    switchTab('jobs');

    // Auto-trigger the search
    setTimeout(() => {
      $('#btnSearchJobs').click();
    }, 400);

    showToast('正在基于简历内容推荐岗位...', 'info');
  }

  // ============================================================
  // Initialization
  // ============================================================
  function init() {
    initTabs();
    initModeSelector();
    initFileUpload();
    initCareerTags();
    initStartQuestions();
    initGenerateResume();
    initBackStep();
    initRegenerate();
    initCopyResume();
    initJobSearch();
    initFilterBar();
    initRecommendButtons();

    console.log('🔥 OfferForge 铸职工坊 · Initialized');
    console.log('📋 简历分析 | AI生成 | 岗位推荐 | 类型筛选');
  }

  // Wire up "推荐岗位" buttons
  function initRecommendButtons() {
    const btnUpload = $('#btnRecommendFromUpload');
    const btnGenerate = $('#btnRecommendFromGenerate');

    if (btnUpload) {
      btnUpload.addEventListener('click', () => {
        navigateToJobRecommendation(state.resumeText);
      });
    }

    if (btnGenerate) {
      btnGenerate.addEventListener('click', () => {
        navigateToJobRecommendation(state.generatedResume);
      });
    }
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
