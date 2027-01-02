import { NightStreet } from '@/features/night-street/NightStreet'
import { streetWords } from '@/features/night-street/words'

export default function NightStreetPage() {
  return <NightStreet words={streetWords()} />
}
