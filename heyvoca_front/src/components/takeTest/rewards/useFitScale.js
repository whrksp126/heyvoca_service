import { useLayoutEffect, useState } from 'react';

/**
 * 고정 폭(baseW) 무대를 감싼 요소(ref)의 실제 폭에 맞춰 줄일 배율(0~1)을 돌려준다.
 * 폴더블처럼 창 폭이 바뀌어도(접기/펴기) ResizeObserver 로 다시 잰다.
 * 무대 안 좌표는 baseW 기준 그대로 두고 transform: scale 로만 줄이는 용도.
 */
export default function useFitScale(ref, baseW) {
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth;
      if (!w) return;
      const next = Math.min(1, w / baseW);
      setFit((prev) => (Math.abs(prev - next) < 0.005 ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, baseW]);
  return fit;
}
