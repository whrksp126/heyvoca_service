import allBook from '../../assets/hv/home/book@2x.webp'

const art = import.meta.glob('../../assets/hv/shop/*@2x.webp', { eager: true, query: '?url', import: 'default' })
/** 단어장 표지 그림 — 키(bk_daily 등)가 없으면 '내 모든 단어' 책 그림 */
export const coverSrc = (k) => (k ? art[`../../assets/hv/shop/${k}@2x.webp`] : allBook)
