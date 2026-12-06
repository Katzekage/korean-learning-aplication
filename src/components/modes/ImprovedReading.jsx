import React, { useState, useEffect, useRef } from 'react';
import { speak } from '../../utils';

const READING_CONTENT = {
  beginner: [
    {
      title: 'Simple Introduction',
      korean: '안녕하세요. 저는 학생입니다. 나는 매일 학교에 갑니다. 학교는 재미있습니다. 나는 책을 읽습니다.',
      english: 'Hello. I am a student. I go to school every day. School is fun. I read books.',
      phrases: [
        { kr: '안녕하세요', en: 'Hello' },
        { kr: '저는 학생입니다', en: 'I am a student' },
        { kr: '매일', en: 'every day' },
        { kr: '학교에 갑니다', en: 'go to school' },
        { kr: '재미있습니다', en: 'is fun' },
        { kr: '책을 읽습니다', en: 'read books' },
      ],
    },
    {
      title: 'Daily Routine',
      korean: '아침에 일어납니다. 양치를 합니다. 아침을 먹습니다. 옷을 입습니다. 학교에 갑니다.',
      english: 'I wake up in the morning. I brush my teeth. I eat breakfast. I put on clothes. I go to school.',
      phrases: [
        { kr: '아침에', en: 'in the morning' },
        { kr: '일어납니다', en: 'wake up' },
        { kr: '양치를 합니다', en: 'brush teeth' },
        { kr: '아침을 먹습니다', en: 'eat breakfast' },
        { kr: '옷을 입습니다', en: 'put on clothes' },
        { kr: '학교에 갑니다', en: 'go to school' },
      ],
    },
  ],
  intermediate: [
    {
      title: 'At the Coffee Shop',
      korean: '카페에 가면 커피를 마십니다. 아메리카노는 쓰지만 맛있습니다. 친구를 만나서 이야기합니다. 케이크도 먹고 커피도 마십니다.',
      english: 'When I go to a cafe, I drink coffee. Americano is bitter but delicious. I meet my friend and chat. I eat cake and drink coffee.',
      phrases: [
        { kr: '카페에 가면', en: 'when I go to cafe' },
        { kr: '커피를 마십니다', en: 'drink coffee' },
        { kr: '아메리카노는 쓰지만', en: 'americano is bitter but' },
        { kr: '맛있습니다', en: 'is delicious' },
        { kr: '친구를 만나서', en: 'meet my friend' },
        { kr: '이야기합니다', en: 'and chat' },
        { kr: '케이크도 먹고', en: 'eat cake' },
      ],
    },
    {
      title: 'Korean Culture',
      korean: '한국 문화는 매우 흥미롭습니다. 한글은 간단하지만 체계적입니다. 한국 음식은 맛있고 건강합니다. 많은 사람들이 한국 드라마를 봅니다.',
      english: 'Korean culture is very interesting. Hangul is simple but systematic. Korean food is delicious and healthy. Many people watch Korean dramas.',
      phrases: [
        { kr: '한국 문화는', en: 'Korean culture is' },
        { kr: '매우 흥미롭습니다', en: 'very interesting' },
        { kr: '한글은 간단하지만', en: 'Hangul is simple but' },
        { kr: '체계적입니다', en: 'is systematic' },
        { kr: '한국 음식은', en: 'Korean food is' },
        { kr: '맛있고 건강합니다', en: 'delicious and healthy' },
        { kr: '한국 드라마를 봅니다', en: 'watch Korean dramas' },
      ],
    },
  ],
  advanced: [
    {
      title: 'Technology and Society',
      korean: '현대 사회에서 기술의 발전은 우리 생활을 크게 변화시켰습니다. 인공지능과 빅데이터는 미래의 핵심 기술입니다. 그러나 우리는 기술의 부작용도 고려해야 합니다. 개인정보 보호와 윤리적 사용이 중요합니다.',
      english: 'In modern society, technological advancement has greatly changed our lives. Artificial intelligence and big data are core technologies of the future. However, we must also consider the side effects of technology. Personal information protection and ethical use are important.',
      phrases: [
        { kr: '현대 사회에서', en: 'in modern society' },
        { kr: '기술의 발전은', en: 'technological advancement' },
        { kr: '우리 생활을 크게 변화시켰습니다', en: 'greatly changed our lives' },
        { kr: '인공지능과 빅데이터는', en: 'AI and big data are' },
        { kr: '미래의 핵심 기술입니다', en: 'core technologies of the future' },
        { kr: '기술의 부작용도 고려해야 합니다', en: 'must also consider side effects of technology' },
        { kr: '개인정보 보호와 윤리적 사용이', en: 'personal information protection and ethical use' },
        { kr: '중요합니다', en: 'are important' },
      ],
    },
    {
      title: 'Education and Learning',
      korean: '효과적인 학습은 단순히 많은 양의 정보를 암기하는 것이 아닙니다. 오히려 깊은 이해와 비판적 사고 능력을 개발하는 것입니다. 학습자는 능동적으로 지식을 구성하고 실제 문제에 적용해야 합니다. 이러한 과정에서 피드백과 반성이 매우 중요한 역할을 합니다.',
      english: 'Effective learning is not simply memorizing a large amount of information. Rather, it is developing deep understanding and critical thinking skills. Learners must actively construct knowledge and apply it to real problems. In this process, feedback and reflection play a very important role.',
      phrases: [
        { kr: '효과적인 학습은', en: 'Effective learning is' },
        { kr: '단순히 많은 양의 정보를 암기하는 것이 아닙니다', en: 'not simply memorizing information' },
        { kr: '깊은 이해와 비판적 사고 능력을 개발하는 것입니다', en: 'is developing deep understanding and critical thinking' },
        { kr: '학습자는 능동적으로', en: 'learners must actively' },
        { kr: '지식을 구성하고 실제 문제에 적용해야 합니다', en: 'construct knowledge and apply to real problems' },
        { kr: '피드백과 반성이 매우 중요한 역할을 합니다', en: 'feedback and reflection play important roles' },
      ],
    },
  ],
};

export default function ImprovedReading({ onBack }) {
  const [difficulty, setDifficulty] = useState('beginner');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [highlightedPhrase, setHighlightedPhrase] = useState(null);
  const textRef = useRef(null);

  const content = READING_CONTENT[difficulty][currentIndex];

  const speakPhrase = (phrase) => {
    speak(phrase, 0.9);
  };

  const handlePhraseClick = (phrase) => {
    setHighlightedPhrase(phrase.kr);
    speakPhrase(phrase.kr);
  };

  const renderTextWithHighlight = () => {
    if (!highlightedPhrase) return content.korean;

    const regex = new RegExp(`(${highlightedPhrase})`, 'g');
    const parts = content.korean.split(regex);

    return (
      <div className="flex flex-wrap gap-0">
        {parts.map((part, idx) => (
          <span
            key={idx}
            className={part === highlightedPhrase ? 'bg-green-600 text-white px-1 rounded font-bold' : ''}
          >
            {part}
          </span>
        ))}
      </div>
    );
  };

  const handleNext = () => {
    if (currentIndex < READING_CONTENT[difficulty].length - 1) {
      setCurrentIndex(currentIndex + 1);
      setHighlightedPhrase(null);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
      setHighlightedPhrase(null);
    }
  };

  const handleDifficultyChange = (newDifficulty) => {
    setDifficulty(newDifficulty);
    setCurrentIndex(0);
    setHighlightedPhrase(null);
  };

  return (
    <div className="p-4 min-h-screen flex flex-col gap-4 bg-pitch text-text">
      {/* Back Button */}
      <button
        onClick={onBack}
        className="px-3 py-2 bg-accent text-pitch font-bold rounded text-sm hover:bg-opacity-90 self-start"
      >
        Back
      </button>

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-accent">📖 Reading Practice</h1>
        
        {/* Difficulty Selector */}
        <div className="flex gap-2 mt-3 mb-4">
          {['beginner', 'intermediate', 'advanced'].map(level => (
            <button
              key={level}
              onClick={() => handleDifficultyChange(level)}
              className={`px-4 py-2 rounded font-bold text-sm transition ${
                difficulty === level
                  ? 'bg-accent text-pitch'
                  : 'bg-gray-900 text-gray-400 hover:text-gray-200'
              }`}
            >
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </button>
          ))}
        </div>

        {/* Title */}
        <h2 className="text-lg font-bold text-accent mt-3">{content.title}</h2>
        <div className="text-xs text-gray-500 mt-1">
          {currentIndex + 1} of {READING_CONTENT[difficulty].length}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 overflow-hidden">
        {/* Korean Text (Left) */}
        <div className="flex-1 flex flex-col gap-2 overflow-y-auto border border-gray-800 p-4 rounded bg-gray-950">
          <div className="text-sm text-gray-500 mb-2">🇰🇷 Korean Text</div>
          <div ref={textRef} className="text-lg leading-relaxed text-text">
            {renderTextWithHighlight()}
          </div>
        </div>

        {/* English Translation (Right) */}
        <div className="flex-1 flex flex-col gap-2 overflow-y-auto border border-gray-800 p-4 rounded bg-gray-950">
          <div className="text-sm text-gray-500 mb-2">🇬🇧 English Translation</div>
          <div className="text-lg leading-relaxed text-gray-300">
            {content.english}
          </div>
        </div>
      </div>

      {/* Phrases Section */}
      <div className="border-t border-gray-800 pt-4">
        <div className="text-sm font-bold text-accent mb-3">Click phrase to highlight & hear pronunciation</div>
        <div className="flex flex-wrap gap-2">
          {content.phrases.map((phrase, idx) => (
            <button
              key={idx}
              onClick={() => handlePhraseClick(phrase)}
              className={`px-3 py-2 rounded text-sm font-mono transition ${
                highlightedPhrase === phrase.kr
                  ? 'bg-green-600 text-white border-green-500 border'
                  : 'bg-gray-900 text-text border border-gray-700 hover:border-accent'
              }`}
            >
              <div className="font-bold">{phrase.kr}</div>
              <div className="text-xs text-gray-400">{phrase.en}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="flex gap-2 justify-center">
        <button
          onClick={handlePrevious}
          disabled={currentIndex === 0}
          className="px-4 py-2 bg-gray-900 text-gray-400 disabled:opacity-50 rounded font-bold hover:text-text"
        >
          ← Previous
        </button>
        <button
          onClick={() => setHighlightedPhrase(null)}
          className="px-4 py-2 bg-gray-900 text-gray-400 rounded font-bold hover:text-accent"
        >
          Clear Highlight
        </button>
        <button
          onClick={handleNext}
          disabled={currentIndex === READING_CONTENT[difficulty].length - 1}
          className="px-4 py-2 bg-gray-900 text-gray-400 disabled:opacity-50 rounded font-bold hover:text-text"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
