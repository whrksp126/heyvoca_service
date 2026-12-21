import React, { createContext, useContext, useEffect, useState } from 'react';
import { setDefaultStatusBarStyle } from '../utils/statusBarManager';
import postMessageManager from '../utils/postMessageManager';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  // 초기 테마 설정: localStorage 확인 -> 없으면 시스템 설정 확인
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      return savedTheme;
    }
    return 'system';
  });

  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const root = window.document.documentElement;

    const applyTheme = () => {
      let effectiveTheme = theme;

      if (theme === 'system') {
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        effectiveTheme = systemPrefersDark ? 'dark' : 'light';
      }
      // 새 화면(v2)으로 들어가는 사용자는 늘 밝은 테마 — 로딩 스플래시 → 홈 사이에 앱 배경이
      // 다크 모드 색(검정)으로 잠깐 바뀌어 보이지 않게 한다.
      try { if (localStorage.getItem('hv2') === '1') effectiveTheme = 'light'; } catch { /* noop */ }

      if (effectiveTheme === 'dark') {
        root.classList.add('dark');
        setIsDark(true);
      } else {
        root.classList.remove('dark');
        setIsDark(false);
      }

      setDefaultStatusBarStyle(effectiveTheme === 'dark' ? 'light-content' : 'dark-content');
      postMessageManager.sendMessageToReactNative('setNativeTheme', { theme: effectiveTheme });
    };

    applyTheme();

    // 시스템 테마 변경 감지
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (theme === 'system') {
        applyTheme();
      }
    };

    mediaQuery.addEventListener('change', handleChange);

    // localStorage 저장
    if (theme === 'system') {
      localStorage.removeItem('theme');
    } else {
      localStorage.setItem('theme', theme);
    }

    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  const toggleTheme = (newTheme) => {
    setTheme(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme: toggleTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
