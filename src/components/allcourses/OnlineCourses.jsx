import React from 'react'
import { Link } from 'react-router-dom'
import Title from '../common/title/Title'
import { online } from '../../dummydata'
import { courseLink, hasLanguageTab } from './languageTabs'

const OnlineCourses = () => {
  return (
    <>
        <section className='online'>
            <div className="container">
                <Title subtitle="SPECIALISED TRACKS" title="Courses for work and exams"/>
                <div className="content grid3">
                    {online.map((val) => {
                        const inner = (
                            <>
                                <div className="img">
                                    <img src={val.cover} alt="" width="80" height="80" loading="lazy" decoding="async" />
                                </div>
                                <h1>{val.courseName}</h1>
                                <span>{val.course}</span>
                            </>
                        )
                        if (val.languages) {
                            return (
                                <div className="box" key={val.courseName}>
                                    {inner}
                                    <div className="lang-chips">
                                        {val.languages.map((l) => hasLanguageTab(l)
                                            ? <Link key={l} to={courseLink(l)} className="chip">{l}</Link>
                                            : <span key={l} className="chip chip-soon" title="Coming soon">{l}</span>
                                        )}
                                    </div>
                                </div>
                            )
                        }
                        return (
                            <Link className="box" key={val.courseName} to={courseLink(val.language)} aria-label={`${val.courseName}: see ${val.language} courses`}>
                                {inner}
                            </Link>
                        )
                    })}
                </div>
            </div>
        </section>
    </>
  )
}

export default OnlineCourses
