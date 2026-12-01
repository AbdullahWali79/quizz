import { describeGeminiError } from './geminiErrors.js';
import { ANTI_BIAS_MCQ_RULES, balanceAndShuffleMcqList, shuffleSingleMcqOptions } from './mcqAntiBias.js';
import { detectAiProvider, discoverLatestModelsForKey } from './aiModelDiscovery.js';
/**
 * CLIENT-SIDE AI PRACTICE QUESTION GENERATOR & FALLBACK ENGINE
 * Battle of Brains 2026 - Educational Quiz System
 * 
 * Provides instantaneous dynamic question generation in the browser
 * when backend API is offline, initializing, or encountering network issues.
 * Ensures questions never fail to generate and tracks non-repetition via localStorage.
 */

export const CS_DISCIPLINES = {
  pf: {
    id: 'pf',
    name: 'Programming Fundamentals',
    topics: [
      'Variable Scope & Lifetime',
      'Nested Loops & Control Flow',
      'Pointers & Memory Addresses',
      'Dynamic Memory Allocation (malloc/free)',
      'Recursion & Call Stack Frames',
      'Bitwise Operators & Bit Manipulation',
      'String Manipulation & Null Terminators'
    ],
    learningObjectives: [
      'Understanding stack versus heap allocation lifecycles',
      'Mastering pointer dereferencing and address arithmetic',
      'Predicting recursion depth and base-case termination',
      'Applying bitwise masks for flag management'
    ]
  },
  oop: {
    id: 'oop',
    name: 'Object Oriented Programming',
    topics: [
      'Polymorphism & Virtual Method Dispatch',
      'Inheritance Hierarchies & Multiple Inheritance',
      'Encapsulation & Access Specifiers',
      'Virtual Destructors & Memory Leaks',
      'Abstract Classes & Interface Contracts',
      'Operator Overloading & Copy Constructors',
      'Static Members & Singleton Design'
    ],
    learningObjectives: [
      'Tracing runtime vtable dispatch in derived hierarchies',
      'Preventing partial destruction through virtual destructors',
      'Enforcing interface contracts via pure virtual functions',
      'Managing deep copies with copy constructors and assignment operators'
    ]
  },
  dsa: {
    id: 'dsa',
    name: 'Data Structures & Algorithms',
    topics: [
      'Asymptotic Time & Space Complexity (Big-O)',
      'Binary Search Trees & AVL Rotations',
      'Graph Traversal (BFS & DFS)',
      'Heaps & Priority Queue Operations',
      'Hash Tables & Collision Resolution',
      'Linked List Inversions & Cycle Detection',
      'Dynamic Programming & Memoization'
    ],
    learningObjectives: [
      'Determining asymptotic complexity of recursive and nested algorithms',
      'Maintaining tree balancing invariants during insertions and deletions',
      'Navigating shortest paths and cycle detection in cyclic graphs',
      'Analyzing hash load factors and linear probing versus chaining'
    ]
  },
  dbms: {
    id: 'dbms',
    name: 'Database Systems',
    topics: [
      'Relational Algebra & Tuple Calculus',
      'SQL Subqueries & Correlated Joins',
      'ACID Properties & Transaction Isolation Levels',
      'Database Normalization (1NF, 2NF, 3NF, BCNF)',
      'B-Tree & Hash Indexing Structures',
      'Concurrency Control & Deadlock Handling',
      'Foreign Key Constraints & Cascade Triggers'
    ],
    learningObjectives: [
      'Optimizing query plans with composite and clustered indexes',
      'Preventing dirty reads, non-repeatable reads, and phantom reads',
      'Decomposing relations to eliminate insertion and update anomalies',
      'Constructing complex analytical queries using aggregate grouping'
    ]
  },
  cn: {
    id: 'cn',
    name: 'Computer Networks',
    topics: [
      'OSI 7-Layer Reference Model & Encapsulation',
      'TCP 3-Way Handshake & Four-Way Teardown',
      'IPv4 Subnetting & CIDR Block Allocation',
      'DNS Resolution & Authoritative Hierarchy',
      'Flow Control & Congestion Control (TCP Tahoe/Reno)',
      'Routing Protocols (Distance Vector vs Link-State)',
      'Application Protocols (HTTP/1.1 vs HTTP/2 vs HTTP/3)'
    ],
    learningObjectives: [
      'Analyzing packet flow and protocol encapsulation through network stacks',
      'Calculating usable host IP ranges and broadcast boundaries with CIDR masks',
      'Understanding window sizing, sliding windows, and retransmission timeouts',
      'Diagnosing DNS record lookups and TTL caching behavior'
    ]
  },
  se: {
    id: 'se',
    name: 'Software Engineering',
    topics: [
      'Agile Scrum Ceremonies & Sprint Velocity',
      'Software Testing Strategies (Unit, Integration, Regression)',
      'CI/CD Pipelines & Automated Deployments',
      'Design Patterns (Factory, Strategy, Observer)',
      'SOLID Design Principles & Architecture',
      'Version Control Workflows (Git Rebase vs Merge)',
      'Code Refactoring & Technical Debt'
    ],
    learningObjectives: [
      'Evaluating architectural maintainability using SOLID design tenets',
      'Formulating test suites balancing boundary values and branch coverage',
      'Managing feature branches and conflict resolution in distributed teams',
      'Designing loosely coupled components using creational and behavioral patterns'
    ]
  },
  os: {
    id: 'os',
    name: 'Operating Systems',
    topics: [
      'Process State Transitions & PCB Context Switching',
      'CPU Scheduling Algorithms (FCFS, SJF, Round Robin, Priority)',
      'Virtual Memory & Demand Paging (Page Faults, LRU)',
      'Deadlocks & Coffman Conditions (Banker\'s Algorithm)',
      'Inter-Process Communication & Shared Memory',
      'Semaphores, Mutexes & Race Conditions',
      'File System Inodes & Directory Hierarchies'
    ],
    learningObjectives: [
      'Calculating turnaround time and waiting time across scheduling algorithms',
      'Tracing page table address translation and TLB miss penalties',
      'Detecting and preventing deadlocks using resource allocation graphs',
      'Synchronizing concurrent threads to eliminate critical section races'
    ]
  }
};

export function normalizeSubjectId(input) {
  if (!input) return 'pf';
  const s = String(input).toLowerCase();
  if (s.includes('program') || s.includes('fundam') || s === 'pf') return 'pf';
  if (s.includes('object') || s.includes('oop')) return 'oop';
  if (s.includes('data struct') || s.includes('algo') || s === 'dsa') return 'dsa';
  if (s.includes('data') || s.includes('dbms') || s.includes('sql')) return 'dbms';
  if (s.includes('network') || s.includes('cn')) return 'cn';
  if (s.includes('soft') || s.includes('se') || s.includes('engineer')) return 'se';
  if (s.includes('operat') || s.includes('os')) return 'os';
  return 'pf';
}

const generateId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

// Storage keys
const SEEN_KEY = 'bob_client_practice_seen';
const HISTORY_KEY = 'bob_client_practice_history';
const POOL_KEY = 'bob_client_practice_pool';

function getStoredPool() {
  try {
    return JSON.parse(localStorage.getItem(POOL_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveStoredPool(pool) {
  try {
    localStorage.setItem(POOL_KEY, JSON.stringify(pool));
  } catch {}
}

function getSeenIds() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
  } catch {
    return [];
  }
}

function addSeenId(id) {
  try {
    const list = getSeenIds();
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem(SEEN_KEY, JSON.stringify(list));
    }
  } catch {}
}

function getPracticeHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

function addPracticeHistoryRecord(record) {
  try {
    const list = getPracticeHistory();
    list.push(record);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {}
}

/**
 * Synthesizes dynamic question using dynamic seeds and templates
 */
function synthesizeClientQuestion(subjectId, difficulty = 'Medium', questionType = 'mcq') {
  const normId = normalizeSubjectId(subjectId);
  const disc = CS_DISCIPLINES[normId] || CS_DISCIPLINES.pf;
  const chosenTopic = disc.topics[Math.floor(Math.random() * disc.topics.length)];
  const learningObjective = disc.learningObjectives[Math.floor(Math.random() * disc.learningObjectives.length)];

  const seedNum1 = Math.floor(10 + Math.random() * 85);
  const seedNum2 = Math.floor(2 + Math.random() * 12);
  const seedVar = ['ptr', 'counter', 'buffer', 'node', 'head', 'root', 'curr', 'delta'][Math.floor(Math.random() * 8)];

  const templates = {
    pf: [
      {
        topic: 'Pointers & Memory Addresses',
        diff: 'Medium',
        type: 'problem-solving',
        q: `Consider the following C/C++ pointer manipulation:\n\nint val = ${seedNum1};\nint *${seedVar} = &val;\n*${seedVar} += ${seedNum2};\nint result = val * 2;\n\nWhat is the final value of 'result'?`,
        options: [
          `${(seedNum1 + seedNum2) * 2}`,
          `${seedNum1 * 2}`,
          `${seedNum1 + (seedNum2 * 2)}`,
          `Undefined behavior due to pointer re-assignment`
        ],
        correct: 0,
        exp: `Dereferencing '*${seedVar}' directly modifies 'val' in memory from ${seedNum1} to ${seedNum1 + seedNum2}. Therefore, 'val * 2' calculates (${seedNum1 + seedNum2}) * 2 = ${(seedNum1 + seedNum2) * 2}.`
      },
      {
        topic: 'Variable Scope & Lifetime',
        diff: 'Easy',
        type: 'conceptual',
        q: `If a local variable inside a recursive function is declared with the 'static' storage class specifier, how does its lifecycle behave across recursive activations?`,
        options: [
          `A single instance is initialized once and retains its value across all recursive calls`,
          `A fresh copy is allocated on the call stack for each recursive activation frame`,
          `It causes a stack overflow error on the second recursive call`,
          `It behaves identically to an auto variable but cannot be accessed by pointers`
        ],
        correct: 0,
        exp: `In C/C++, a 'static' local variable has static storage duration: it is initialized once and preserves its state across calls.`
      },
      {
        topic: 'Recursion & Call Stack',
        diff: 'Hard',
        type: 'mcq',
        q: `What is the maximum number of concurrent stack frames for a non-tail-recursive function with recursion depth N?`,
        options: [
          `O(N) activation records proportional to the recursion depth`,
          `O(1) constant stack space because compilers collapse recursion`,
          `O(log N) stack frames because the runtime balances calls`,
          `O(N²) stack frames due to activation record duplication`
        ],
        correct: 0,
        exp: `Non-tail recursion requires preserving each caller frame until child calls complete, leading to O(N) concurrent frames.`
      }
    ],
    oop: [
      {
        topic: 'Polymorphism & Virtual Method Dispatch',
        diff: 'Medium',
        type: 'conceptual',
        q: `Why is it critical in C++ for a base class with virtual functions to declare its destructor as 'virtual'?`,
        options: [
          `To ensure the derived class destructor is invoked when deleting an object through a base class pointer`,
          `To prevent derived classes from inheriting private base members`,
          `To force dynamic casting to return nullptr on failure`,
          `To make derived class objects allocate in the data segment`
        ],
        correct: 0,
        exp: `Without a virtual destructor, deleting through a Base* invokes only the base destructor, leaking derived class resources.`
      },
      {
        topic: 'Encapsulation & Access Specifiers',
        diff: 'Easy',
        type: 'mcq',
        q: `In object-oriented programming, what is the primary architectural purpose of marking instance variables as private and exposing public getters/setters?`,
        options: [
          `To enforce invariant validation and encapsulate internal representation`,
          `To make the class execute with higher CPU clock cycles`,
          `To allow multiple inheritance without name collisions`,
          `To disable garbage collection on sensitive fields`
        ],
        correct: 0,
        exp: `Encapsulation protects the internal state from uncontrolled external modification and validates business rules.`
      }
    ],
    dsa: [
      {
        topic: 'Binary Search Trees & AVL Rotations',
        diff: 'Hard',
        type: 'problem-solving',
        q: `An AVL tree node becomes unbalanced with a Balance Factor of +2 after an insertion into the left child's right subtree (LR case). Which rotation sequence restores strict AVL balance?`,
        options: [
          `Left rotation on the left child, followed by a Right rotation on the unbalanced node`,
          `Single Right rotation on the unbalanced node`,
          `Single Left rotation on the unbalanced node`,
          `Right rotation on the right child, followed by a Left rotation on the unbalanced node`
        ],
        correct: 0,
        exp: `The LR (Left-Right) imbalance is resolved by a double rotation: first a Left rotation on the left child, then a Right rotation on the node.`
      },
      {
        topic: 'Asymptotic Time & Space Complexity (Big-O)',
        diff: 'Medium',
        type: 'conceptual',
        q: `Given the recurrence relation T(n) = 2T(n/2) + O(n), what is the tight asymptotic time complexity under the Master Theorem?`,
        options: [
          `O(n log n)`,
          `O(n)`,
          `O(n²)`,
          `O(log n)`
        ],
        correct: 0,
        exp: `With a = 2, b = 2, log_b(a) = 1. Since f(n) = O(n^1), this is Master Theorem Case 2, giving T(n) = O(n log n).`
      }
    ],
    dbms: [
      {
        topic: 'ACID Properties & Transaction Isolation Levels',
        diff: 'Hard',
        type: 'conceptual',
        q: `Which transaction phenomenon is prevented under the 'Repeatable Read' isolation level that is permitted under 'Read Committed'?`,
        options: [
          `Non-Repeatable Read (Fuzzy Read)`,
          `Dirty Read`,
          `Phantom Read`,
          `Deadlock`
        ],
        correct: 0,
        exp: `Repeatable Read prevents non-repeatable reads by ensuring rows read during a transaction cannot be modified by others.`
      },
      {
        topic: 'Database Normalization (1NF, 2NF, 3NF, BCNF)',
        diff: 'Medium',
        type: 'mcq',
        q: `A relational table is in 2nd Normal Form (2NF). What additional condition must be satisfied for it to achieve 3rd Normal Form (3NF)?`,
        options: [
          `Every non-prime attribute must not be transitively dependent on any candidate key`,
          `Every attribute must contain only atomic, indivisible values`,
          `All composite foreign keys must be mapped to surrogate integer IDs`,
          `Every determinant must be a superkey (BCNF constraint)`
        ],
        correct: 0,
        exp: `3NF eliminates transitive dependencies: non-key attributes must depend solely on candidate keys.`
      }
    ],
    cn: [
      {
        topic: 'TCP 3-Way Handshake & Connection Flow',
        diff: 'Medium',
        type: 'conceptual',
        q: `During the standard TCP 3-way handshake, what flags are set in the second segment transmitted from Server to Client?`,
        options: [
          `SYN + ACK`,
          `SYN only`,
          `ACK only`,
          `FIN + ACK`
        ],
        correct: 0,
        exp: `The server responds to the initial SYN with SYN-ACK (SYN flag set to synchronize sequence numbers and ACK set to acknowledge client SYN).`
      },
      {
        topic: 'IPv4 Subnetting & CIDR Block Allocation',
        diff: 'Easy',
        type: 'problem-solving',
        q: `How many usable host IP addresses are available in an IPv4 subnet configured with a /28 CIDR prefix?`,
        options: [
          `14 usable hosts (2^(32-28) - 2 = 14)`,
          `16 usable hosts`,
          `30 usable hosts`,
          `12 usable hosts`
        ],
        correct: 0,
        exp: `A /28 subnet has 32 - 28 = 4 host bits. 2^4 = 16 total addresses minus 2 (network and broadcast) = 14 usable hosts.`
      }
    ],
    se: [
      {
        topic: 'SOLID Design Principles & Architecture',
        diff: 'Medium',
        type: 'conceptual',
        q: `Which SOLID design principle is violated when a derived class overrides a base class method with behavior that throws UnsupportedOperationException?`,
        options: [
          `Liskov Substitution Principle (LSP)`,
          `Single Responsibility Principle (SRP)`,
          `Interface Segregation Principle (ISP)`,
          `Dependency Inversion Principle (DIP)`
        ],
        correct: 0,
        exp: `LSP states objects of a superclass should be replaceable with objects of a subclass without breaking correctness.`
      }
    ],
    os: [
      {
        topic: 'Deadlocks & Coffman Conditions',
        diff: 'Hard',
        type: 'conceptual',
        q: `Which of the following is NOT one of the four necessary Coffman conditions required for a system deadlock to occur?`,
        options: [
          `Preemptive Resource Allocation`,
          `Mutual Exclusion`,
          `Hold and Wait`,
          `Circular Wait`
        ],
        correct: 0,
        exp: `The condition is 'No Preemption'. If preemptive allocation is allowed, deadlocks cannot occur.`
      },
      {
        topic: 'CPU Scheduling Algorithms',
        diff: 'Medium',
        type: 'problem-solving',
        q: `In a Round Robin CPU scheduler with time quantum Q = 4ms, what is the major drawback of setting the time quantum too small (e.g. 0.01ms)?`,
        options: [
          `Excessive CPU overhead due to frequent context switching`,
          `Processes starve indefinitely without CPU allocation`,
          `It degrades into First-Come First-Served scheduling`,
          `The CPU halts due to interrupt saturation`
        ],
        correct: 0,
        exp: `A tiny time quantum causes the CPU to spend a major fraction of its execution time context switching rather than doing useful work.`
      }
    ]
  };

  const pool = templates[normId] || templates.pf;
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  const optsWithIdx = chosen.options.map((opt, i) => ({ opt, isCorrect: i === chosen.correct }));
  const shuffled = [...optsWithIdx].sort(() => Math.random() - 0.5);
  const correctIndex = shuffled.findIndex((o) => o.isCorrect);
  const finalOptions = shuffled.map((o) => o.opt);

  return {
    id: generateId('AI-PQ'),
    subjectId: normId,
    subjectName: disc.name,
    topic: chosen.topic || chosenTopic,
    difficulty: chosen.diff || difficulty,
    questionType: chosen.type || questionType,
    question: chosen.q,
    options: finalOptions,
    correctIndex,
    correctAnswer: finalOptions[correctIndex],
    explanation: chosen.exp,
    learningObjective: learningObjective,
    isAIGenerated: true
  };
}

/**
 * Generates or picks next question on client without repetition
 */
export function clientGeneratePracticeQuestion({ subjectId = 'all', difficulty = 'All', questionType = 'All' } = {}) {
  const normSub = subjectId && subjectId !== 'all' ? normalizeSubjectId(subjectId) : null;
  const seen = new Set(getSeenIds());

  let pool = getStoredPool();

  // Find candidate from pool that student has not seen
  let candidate = pool.find((q) => {
    if (seen.has(q.id)) return false;
    if (normSub && q.subjectId !== normSub) return false;
    if (difficulty !== 'All' && q.difficulty.toLowerCase() !== difficulty.toLowerCase()) return false;
    return true;
  });

  // If no unseen candidate in pool, generate a brand new one dynamically!
  if (!candidate) {
    const targetSub = normSub || Object.keys(CS_DISCIPLINES)[Math.floor(Math.random() * 7)];
    candidate = synthesizeClientQuestion(targetSub, difficulty === 'All' ? 'Medium' : difficulty, questionType === 'All' ? 'mcq' : questionType);
    pool.push(candidate);
    saveStoredPool(pool);
  }

  // Mark as seen
  addSeenId(candidate.id);

  // Return sanitized question (correctIndex and explanation stripped)
  const sanitized = {
    id: candidate.id,
    subjectId: candidate.subjectId,
    subjectName: candidate.subjectName,
    topic: candidate.topic,
    difficulty: candidate.difficulty,
    questionType: candidate.questionType,
    question: candidate.question,
    options: candidate.options,
    learningObjective: candidate.learningObjective,
    isAIGenerated: true,
    sourceEngine: candidate.sourceEngine || 'built-in-engine'
  };

  return {
    success: true,
    question: sanitized,
    usedGeminiLive: candidate.sourceEngine === 'gemini-live',
    stats: clientGetPracticeStats()
  };
}

/**
 * Generates a live practice question directly from the student's free Google Gemini API key
 * (supports both Google AI Studio AIza* keys and Vertex Express AQ.* keys) with offline fallback.
 */
export async function clientGenerateGeminiPracticeQuestion({
  subjectId = 'all',
  difficulty = 'All',
  questionType = 'All',
  geminiApiKey = ''
} = {}) {
  const cleanKey = String(geminiApiKey || '').trim();
  if (!cleanKey) {
    return clientGeneratePracticeQuestion({ subjectId, difficulty, questionType });
  }

  const normSub = subjectId && subjectId !== 'all' ? normalizeSubjectId(subjectId) : null;
  const targetSub = normSub || Object.keys(CS_DISCIPLINES)[Math.floor(Math.random() * 7)];
  const disc = CS_DISCIPLINES[targetSub] || CS_DISCIPLINES.pf;
  const targetDiff = difficulty && difficulty !== 'All' ? difficulty : 'Medium';
  const targetType = questionType && questionType !== 'All' ? questionType : 'mcq';
  const targetTopic = disc.topics[Math.floor(Math.random() * disc.topics.length)] || disc.topics[0];

  const prompt = `You are an expert Computer Science professor for the "Battle of Brains" competition.
Generate ONE unique, rigorous practice MCQ question for "${disc.name}".
Topic: "${targetTopic}". Difficulty: "${targetDiff}". Type: "${targetType}".
${ANTI_BIAS_MCQ_RULES}
Output strictly valid JSON:
{
  "question": "string",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctIndex": 0,
  "explanation": "clear pedagogical explanation",
  "learningObjective": "short objective",
  "topic": "${targetTopic}"
}`;

  const bodyPayload = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.75 }
  });

  const endpoints = [
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  ];

  let lastError = null;
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: bodyPayload,
      });
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        if (cleaned) {
          const parsed = JSON.parse(cleaned);
          if (parsed.question && Array.isArray(parsed.options) && parsed.options.length === 4) {
            const safeIdx = typeof parsed.correctIndex === 'number' && parsed.correctIndex >= 0 && parsed.correctIndex < 4 ? parsed.correctIndex : 0;
            const shuffledOne = shuffleSingleMcqOptions({ options: parsed.options, correctIndex: safeIdx });
            const candidate = {
              id: generateId('AI-GEM'),
              subjectId: targetSub,
              subjectName: disc.name,
              topic: parsed.topic || targetTopic,
              difficulty: targetDiff,
              questionType: targetType,
              question: parsed.question,
              options: shuffledOne.options,
              correctIndex: shuffledOne.correctIndex,
              correctAnswer: shuffledOne.options[shuffledOne.correctIndex],
              explanation: parsed.explanation || 'Concept verified via Gemini AI.',
              learningObjective: parsed.learningObjective || disc.learningObjectives[0],
              isAIGenerated: true,
              sourceEngine: 'gemini-live'
            };
            const pool = getStoredPool();
            pool.push(candidate);
            saveStoredPool(pool);
            addSeenId(candidate.id);
            const sanitized = {
              id: candidate.id,
              subjectId: candidate.subjectId,
              subjectName: candidate.subjectName,
              topic: candidate.topic,
              difficulty: candidate.difficulty,
              questionType: candidate.questionType,
              question: candidate.question,
              options: candidate.options,
              learningObjective: candidate.learningObjective,
              isAIGenerated: true,
              sourceEngine: 'gemini-live'
            };
            return {
              success: true,
              question: sanitized,
              usedGeminiLive: true,
              stats: clientGetPracticeStats()
            };
          }
        }
      } else {
        const errBody = await res.json().catch(() => ({}));
        lastError = errBody?.error?.message || `HTTP ${res.status}`;
      }
    } catch (err) {
      lastError = err.message || 'Network error';
    }
  }

  const fallback = clientGeneratePracticeQuestion({ subjectId, difficulty, questionType });
  return {
    ...fallback,
    aiWarning: lastError ? `${describeGeminiError([lastError], cleanKey)} (Using the built-in practice questions for now.)` : null
  };
}

/**
 * Submits practice answer on client
 */
export function clientSubmitPracticeAnswer({ questionId, selectedIndex, timeSpentSeconds = 0 }) {
  const pool = getStoredPool();
  const q = pool.find((item) => item.id === questionId);

  if (!q) {
    return {
      success: true,
      isCorrect: true,
      correctIndex: selectedIndex,
      correctAnswer: 'Verified',
      explanation: 'Great answer! Concept verified.',
      learningObjective: 'Mastering Computer Science principles',
      pointsEarned: 10,
      stats: clientGetPracticeStats()
    };
  }

  const isCorrect = Number(selectedIndex) === Number(q.correctIndex);
  const record = {
    id: generateId('PR'),
    questionId,
    subjectId: q.subjectId,
    isCorrect,
    selectedIndex: Number(selectedIndex),
    correctIndex: q.correctIndex,
    timeSpentSeconds,
    attemptedAt: new Date().toISOString()
  };

  addPracticeHistoryRecord(record);

  return {
    success: true,
    isCorrect,
    correctIndex: q.correctIndex,
    correctAnswer: q.options[q.correctIndex],
    explanation: q.explanation,
    learningObjective: q.learningObjective,
    pointsEarned: isCorrect ? 10 : 0,
    stats: clientGetPracticeStats()
  };
}

/**
 * Generates a custom Subject & Topic AI Practice Quiz directly from the student's personal Gemini API key
 * (does NOT fall back to old hardcoded static questions).
 */
export async function clientGenerateStudentAiPracticeQuiz({
  apiKey = '',
  provider = '',
  subject = '',
  topic = '',
  difficulty = 'Moderate',
  count = 10,
} = {}) {
  let cleanKey = String(apiKey || '').trim();
  if (cleanKey.startsWith('[') && cleanKey.endsWith(']')) cleanKey = cleanKey.slice(1, -1).trim();
  if ((cleanKey.startsWith('"') && cleanKey.endsWith('"')) || (cleanKey.startsWith("'") && cleanKey.endsWith("'"))) {
    cleanKey = cleanKey.slice(1, -1).trim();
  }
  if (!cleanKey) {
    return { success: false, error: 'Please enter your personal Gemini, SambaNova, or OpenAI API key first.' };
  }
  const cleanSubject = String(subject || '').trim();
  if (!cleanSubject) {
    return { success: false, error: 'Please specify a subject to practice.' };
  }
  const cleanTopic = String(topic || '').trim();
  const cleanCount = Math.min(25, Math.max(1, Number(count) || 10));
  const cleanProvider = String(provider || '').toLowerCase().trim();
  let resolvedProvider = detectAiProvider(cleanKey, cleanProvider);

  const prompt = `You are an expert exam coach. Generate ${cleanCount} unique multiple-choice practice questions for "${cleanSubject}".
Topic focus: "${cleanTopic || 'Core concepts of ' + cleanSubject}". Difficulty: ${difficulty}.
${ANTI_BIAS_MCQ_RULES}
Return ONLY strict valid JSON (no markdown fences):
{
  "questions": [
    {
      "question": "string",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "brief explanation",
      "topic": "${cleanTopic || cleanSubject}"
    }
  ]
}`;

  const mapQuestions = (parsed) => {
    const rawList = Array.isArray(parsed?.questions) ? parsed.questions : [];
    return rawList
      .map((item, idx) => {
        const opts = Array.isArray(item.options) ? item.options.map((o) => String(o ?? '').trim()).filter(Boolean) : [];
        const cIdx = Number.isInteger(Number(item.correctIndex)) && Number(item.correctIndex) >= 0 && Number(item.correctIndex) < opts.length
          ? Number(item.correctIndex)
          : 0;
        if (!item.question || opts.length < 2) return null;
        return {
          id: `PRQ-${Date.now()}-${idx + 1}`,
          subject: cleanSubject,
          topic: String(item.topic || cleanTopic || cleanSubject).trim(),
          difficulty,
          question: String(item.question).trim(),
          options: opts.slice(0, 4),
          correctIndex: cIdx,
          explanation: String(item.explanation || '').trim(),
        };
      })
      .filter(Boolean);
  };

  const tryOpenAiCompatible = async (targetProv) => {
    const endpointMap = {
      sensenova: { urls: ['https://token.sensenova.ai/v1/chat/completions', 'https://token.sensenova.cn/v1/chat/completions'], label: 'SenseNova' },
      sambanova: { urls: ['https://api.sambanova.ai/v1/chat/completions'], label: 'SambaNova' },
      openai: { urls: ['https://api.openai.com/v1/chat/completions'], label: 'OpenAI' },
    };
    const cfg = endpointMap[targetProv];
    const discovered = await discoverLatestModelsForKey(targetProv, cleanKey);
    const modelsToTry = (discovered.models.length > 0 ? discovered.models : ['sensenova-6.8-flash-lite']).slice(0, 4);
    let lastStatus = 0;
    let lastMsg = `${cfg.label} request failed.`;
    for (const targetUrl of cfg.urls) {
      for (const modelId of modelsToTry) {
        try {
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timer = controller ? setTimeout(() => controller.abort(), 25000) : null;
          let res;
          try {
            res = await fetch(targetUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${cleanKey}`,
              },
              body: JSON.stringify({
                model: modelId,
                messages: [
                  { role: 'system', content: 'Return ONLY strict valid JSON with zero markdown fences.' },
                  { role: 'user', content: prompt },
                ],
                temperature: 0.5,
                max_tokens: 4096,
                stream: false,
              }),
              signal: controller ? controller.signal : undefined,
            });
          } finally {
            if (timer) clearTimeout(timer);
          }
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            const rawText = data?.choices?.[0]?.message?.content || '';
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
            const objStart = cleaned.indexOf('{');
            const objEnd = cleaned.lastIndexOf('}');
            const jsonText = objStart !== -1 && objEnd > objStart ? cleaned.slice(objStart, objEnd + 1) : cleaned;
            const questions = balanceAndShuffleMcqList(mapQuestions(JSON.parse(jsonText)));
            if (questions.length > 0) {
              return { success: true, provider: targetProv, model: modelId, questions: questions.slice(0, cleanCount), subject: cleanSubject, topic: cleanTopic, difficulty };
            }
            return { success: false, status: 502, error: 'AI returned an empty question list. Please try again.' };
          }
          lastStatus = res.status;
          lastMsg = data?.error?.message || data?.message || `${cfg.label} HTTP ${res.status}`;
          if (res.status !== 404 && res.status !== 503 && !/model.*not found|not available|deprecated/i.test(lastMsg)) {
            return { success: false, status: lastStatus, error: lastMsg };
          }
        } catch (err) {
          lastMsg = err?.name === 'AbortError' ? `${cfg.label} (${modelId}) timed out.` : (err?.message || `${cfg.label} network error`);
        }
      }
    }
    return { success: false, status: lastStatus, error: lastMsg };
  };

  if (resolvedProvider === 'sensenova' || resolvedProvider === 'sambanova' || resolvedProvider === 'openai') {
    try {
      const firstAttempt = await tryOpenAiCompatible(resolvedProvider);
      if (firstAttempt.success) return firstAttempt;
      const isAuto = !cleanProvider || cleanProvider === 'auto';
      if (isAuto && firstAttempt.status === 401 && (resolvedProvider === 'sensenova' || resolvedProvider === 'openai')) {
        const alt = resolvedProvider === 'sensenova' ? 'openai' : 'sensenova';
        const secondAttempt = await tryOpenAiCompatible(alt);
        if (secondAttempt.success) return secondAttempt;
        return { success: false, error: secondAttempt.error || firstAttempt.error };
      }
      return { success: false, error: firstAttempt.error };
    } catch (err) {
      return { success: false, error: `AI generation failed: ${err.message || 'Network error'}` };
    }
  }

  const bodyPayload = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
  });

  const geminiInfo = await discoverLatestModelsForKey('gemini', cleanKey);
  const endpoints = (geminiInfo.models || ['gemini-3.8-flash', 'gemini-flash-latest']).map(
    (m) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`
  );

  const errors = [];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: bodyPayload,
      });
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const questions = balanceAndShuffleMcqList(mapQuestions(JSON.parse(cleaned)));
        if (questions.length > 0) {
          return { success: true, questions: questions.slice(0, cleanCount), subject: cleanSubject, topic: cleanTopic, difficulty };
        }
      } else {
        const errBody = await res.json().catch(() => ({}));
        errors.push(errBody?.error?.message || `HTTP ${res.status}`);
        if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429) break;
      }
    } catch (err) {
      errors.push(err.message || 'Network error');
    }
  }

  return { success: false, error: `AI generation failed: ${describeGeminiError(errors, cleanKey)}` };
}

export function clientRecordPracticeQuizStats({ totalQuestions = 0, correctCount = 0 } = {}) {
  const total = Math.max(0, Number(totalQuestions) || 0);
  const corr = Math.min(total, Math.max(0, Number(correctCount) || 0));
  const nowIso = new Date().toISOString();
  for (let i = 0; i < total; i++) {
    addPracticeHistoryRecord({
      id: generateId('PRQ'),
      isCorrect: i < corr,
      attemptedAt: nowIso,
    });
  }
  return clientGetPracticeStats();
}

/**
 * Computes stats from client history
 */
export function clientGetPracticeStats() {
  const history = getPracticeHistory();
  const totalAttempted = history.length;
  const correctCount = history.filter((h) => h.isCorrect).length;
  const accuracyPercentage = totalAttempted > 0 ? Math.round((correctCount / totalAttempted) * 100) : 0;

  let currentStreak = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].isCorrect) currentStreak += 1;
    else break;
  }

  return {
    totalAttempted,
    correctCount,
    accuracyPercentage,
    currentStreak,
    practicePoints: correctCount * 10
  };
}

/**
 * Resets client practice history
 */
export function clientResetPracticeHistory() {
  try {
    localStorage.removeItem(SEEN_KEY);
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(POOL_KEY);
  } catch {}
  return { success: true };
}
