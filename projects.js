/*
 * 项目详情页的本地交互。静态章节、实验表格和分块图可以独立阅读。
 * 不请求外部数据，只有当前页面包含相应控件时才初始化。
 */
"use strict";

/** 根据标题经过阅读线的顺序标记目录。导航本身仍由锚点完成，保留浏览器的前进、后退行为。 */
function trackSections() {
  const entries = Array.from(document.querySelectorAll(".contents a:not(.to-top)"),
    link => ({ link, section: document.getElementById(link.hash.slice(1)) }));
  let active;
  let scheduled = false;
  // 点击末节时页面可能已经滚到底，标题无法抵达屏幕顶部。此时应当选中末节。
  function updateSection() {
    scheduled = false;
    const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const current = bottom ? entries.at(-1) :
      entries.filter(item => item.section.getBoundingClientRect().top <= 110).pop();
    if (active !== current) {
      active?.link.removeAttribute("aria-current");
      current?.link.setAttribute("aria-current", "location");
      active = current;
    }
  }
  // 连续滚动只在下一帧读取一次布局，避免反复计算标题位置。
  function scheduleUpdate() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(updateSection);
    }
  }
  window.addEventListener("scroll", scheduleUpdate, {passive: true});
  window.addEventListener("resize", scheduleUpdate);
  window.addEventListener("pageshow", scheduleUpdate);
  updateSection();
}

/** 比较一个 16 元素块的两种 E2M1 重构误差。最大值由滑块给定，参考值分别取 4 和 6。 */
function setupScaleLab(lab) {
  const peak = lab.querySelector("#peak");
  const weights = [0, 0.5, -0.5, 1, -1.5, 1.5, 2, -2, 2.5, -3, 3, 3.5, -4, 4, -4.5];
  const levels = [0, 0.5, 1, 1.5, 2, 3, 4, 6];
  // 最后一个权重不小于 4.5，保证它始终是最大绝对值。相邻档等距时平方误差相同。
  const cells = [...weights, peak.value].map(value => {
    const cell = document.createElement("span");
    cell.textContent = value;
    lab.querySelector(".weights").append(cell);
    return cell;
  });

  /** 在当前输入下求两种候选的整块均方误差，结果以全精度比较，显示时才舍入。 */
  function evaluateBlock() {
    const maximum = Number(peak.value);
    const block = [...weights, maximum];
    cells.at(-1).textContent = maximum.toFixed(2);
    lab.querySelector("#peak-value").value = maximum.toFixed(2);
    const cards = lab.querySelectorAll(".candidates > div");
    const errors = [4, 6].map((reference, i) => {
      const scale = maximum / reference;
      // 码本正负对称，比较绝对值即可。这里不模拟缩放因子本身的存储舍入。
      const errorsSquared = block.map(weight => Math.min(...levels.map(
        level => (Math.abs(weight) - scale * level) ** 2
      )));
      const mse = errorsSquared.reduce((sum, x) => sum + x, 0) / block.length;
      cards[i].querySelector("span").textContent = "缩放值 " + scale.toFixed(4);
      cards[i].querySelector("strong").textContent = "MSE " + mse.toFixed(5);
      return mse;
    });
    const best = Math.min(...errors);
    cards.forEach((card, i) => card.classList.toggle("selected", errors[i] === best));
    const winner = errors[0] < errors[1] ? 4 : 6;
    lab.querySelector("#winner").textContent = errors[0] === errors[1] ?
      "两个候选的误差相同。" : "这一块选 " + winner + "，重构均方误差更小。";
  }
  peak.addEventListener("input", evaluateBlock);
  evaluateBlock();
  lab.hidden = false;
}

/** 用课程实验的 12 个离散秩查表。同分布和偏移组同时显示，避免切换时混淆对照条件。 */
function setupRankLab(lab) {
  const slider = lab.querySelector("#rank");
  const rows = Array.from(document.querySelectorAll(".rank-table tbody tr"));
  // 样本标准差来自小组 experiment/results.js，按秩索引，依次为同分布普通、白化和偏移普通、白化。均值直接读正文表。
  const deviations = new Map([
    [0, [1.22, 1.22, 1.38, 1.38]],
    [1, [2.17, 2.57, 3.42, 2.06]],
    [2, [3.73, 1.93, 3.79, 2.72]],
    [4, [3.29, 2.49, 3.33, 3.29]],
    [6, [4.28, 0.84, 4.12, 3.50]],
    [8, [3.38, 0.68, 3.25, 3.34]],
    [12, [1.82, 0.50, 3.07, 4.06]],
    [16, [2.86, 0.37, 2.18, 2.65]],
    [24, [1.81, 0.20, 1.64, 1.47]],
    [32, [0.98, 0.09, 0.85, 0.75]],
    [48, [0.16, 0.02, 0.21, 0.17]],
    [64, [0.01, 0.01, 0.01, 0.01]]
  ]);
  slider.max = rows.length - 1;

  /** 仅显示实际采样点，不在未测秩之间插值。屏幕阅读器得到的是秩，并非滑块下标。 */
  function showTrial() {
    const chosen = rows[Number(slider.value)];
    const [rank, ...values] = Array.from(chosen.cells, cell => Number(cell.textContent));
    const spread = deviations.get(rank);
    lab.querySelector("#rank-value").value = rank;
    slider.setAttribute("aria-valuetext", "秩 " + rank);
    rows.forEach(row => row.classList.toggle("highlight", row === chosen));
    lab.querySelectorAll(".meter").forEach((meter, i) => {
      meter.querySelector("b").textContent = values[i].toFixed(2) + "%";
      meter.querySelector("i").style.width = values[i] + "%";
    });
    // 标准差使用百分点，读数顺序与图中两种方法一致。
    lab.querySelectorAll(".error-grid .fine").forEach((note, i) => {
      const pair = spread.slice(2 * i, 2 * i + 2).map(x => x.toFixed(2));
      note.textContent = "样本标准差分别为 " + pair.join(" 和 ") + " 个百分点。";
    });
    lab.querySelector("#rank-result").textContent =
      "秩 " + rank + " 时，同分布误差为 " + values[0] + "% 和 " + values[1] +
      "%，偏移后为 " + values[2] + "% 和 " + values[3] + "%。";
  }
  slider.addEventListener("input", showTrial);
  showTrial();
  lab.hidden = false;
}

// 详情页共享脚本，按现有 DOM 逐项启用，普通内容和原生单选框无需脚本参与。
const scaleLab = document.getElementById("scale-lab");
const rankLab = document.getElementById("rank-lab");
if (scaleLab) setupScaleLab(scaleLab);
if (rankLab) setupRankLab(rankLab);
trackSections();
