import { useRef } from 'react'
import Hero from '@/landing/Hero'
import Story from '@/landing/Story'
import ChipStack from '@/landing/ChipStack'
import Payoff from '@/landing/Payoff'
import Start from '@/landing/Start'
import { useRevealAll } from '@/landing/reveal'
import '@/landing/landing.css'

export default function Home() {
  const root = useRef<HTMLElement>(null)
  useRevealAll(root)
  return (
    <main ref={root} className="home">
      <Hero />
      <Story />
      <ChipStack />
      <Payoff />
      <Start />
    </main>
  )
}
