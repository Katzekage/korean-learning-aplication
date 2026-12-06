# Korean Speed Learner 🚀

A neurobiology-optimized spaced repetition learning system for rapid Korean language acquisition using prediction-error training, XP-based gamification, and multimodal encoding.

## Features

✨ **Scientifically-Designed Learning Modes:**
- **Speed Blitz** - Timed prediction-error training with auto-cycling
- **Pattern Recognition** - Interleaved pattern mixing to force active decoding
- **Reading Practice** - Progressive difficulty with native Korean texts
- **Close Production** - Active speaking practice
- **Hanja Dictionary** - Structural breakdown of Korean characters with pronunciation guide

🎮 **Gamification System:**
- XP-based mastery tracking (0-20 XP per word)
- Level progression (0-100) with CEFR proficiency mapping
- Real-time statistics and accuracy tracking
- Chapter-based learning paths

📊 **Learning Features:**
- 185 cumulative Korean chapters
- Blueprint cards for first-principles compression
- Multimodal encoding (visual + audio + speaking)
- Vocabulary library with filtering by mastery level
- Native audio pronunciation for all words
- Detailed word endings and grammar reference

## How It Works

### The Science Behind It
Based on neurobiology research for optimal learning:

1. **First-Principles Compression** - Learn the core patterns that generate 80% of the language
2. **Prediction-Error Training** - Force your brain to guess before revealing answers
3. **Speed-to-Automaticity** - Train below 1.2 seconds to bypass working memory bottleneck
4. **Interleaving + i+1** - Mix patterns randomly with controlled difficulty
5. **Multimodal Binding** - Engage visual, auditory, and motor pathways simultaneously

### Optimal Daily Rhythm
- **Morning (15 min)**: Speed-Blitz + 10 new cards
- **Afternoon (15 min)**: Mixed interleaved patterns
- **Night (10 min)**: Audio-shadowing before sleep

## Tech Stack

- **Frontend**: React + Vite
- **Styling**: Tailwind CSS
- **Storage**: Browser localStorage for progress tracking
- **Data**: JSON-based chapter system with 185+ vocabulary sets

## Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

The app will open at `http://localhost:5173/`

## Project Structure

```
src/
├── components/
│   ├── modes/              # Learning modes (Speed Blitz, Reading, etc.)
│   ├── AnalysisBoard.jsx   # Statistics dashboard
│   ├── HanjaDictionary.jsx # Reference guide
│   ├── VocabularyLibrary.jsx
│   └── ...
├── data/                   # Korean language data
├── App.jsx                 # Main app component
└── utils.js                # XP tracking and utilities
public/
└── data/
    ├── chapters/           # 185 chapter vocabulary files
    └── chapter_readings.json
```

## Usage

1. **Start with Blueprint** - Each chapter begins with a 1-screen core concept breakdown
2. **Speed Blitz Mode** - Commit to an answer before hitting Space
3. **Track Progress** - XP system shows mastery level for each word
4. **Progressive Reading** - Read authentic Korean texts with vocabulary scaffolding
5. **Build Dictionary Knowledge** - Reference Hanja characters and grammar patterns

## XP System

- **0 XP** - New word
- **1-9 XP** - Struggling (missed or slow)
- **10-19 XP** - Learning (consistent but needs speed)
- **20 XP** - Mastered (instant recall, 1.2s or under)

## Proficiency Levels

Based on cumulative XP:
- **A1** - 0-5 XP average
- **A2** - 5-10 XP average
- **B1** - 10-15 XP average
- **B2** - 15-18 XP average
- **C1** - 18+ XP average

## Contributing

This is a personal learning project. Feel free to fork and adapt for your learning style!

## Author

Built with 💡 for optimal neurobiology-based learning

---

**Remember**: 3×15 minute sprints beat one 2-hour marathon by 2-3x in retention speed. Use this app consistently across your day for maximum results.
