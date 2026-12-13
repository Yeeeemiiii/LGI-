import React from 'react'
import Hero from './hero/hero'
import HomeCarousel from './HomeCarousel'
import HAbout from './hero/HAbout'
import Hblog from './Hblog'

const Home = () => {
  return (
    <>
       <Hero />
       
       <HomeCarousel />
       
       <HAbout/>
       <Hblog/>
    </>
  )
}

export default Home