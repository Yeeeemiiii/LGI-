import React, { useEffect } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { COURSE_LANGUAGES } from './languageTabs'
import "./courses.css"
import { coursesCard } from '../../dummydata'

const CoursesCard = () => {
    const navigate = useNavigate();
    
    // The selected language lives in the address (?lang=French) so cards elsewhere can link to a tab.
    const [params, setParams] = useSearchParams();
    const location = useLocation();
    const selectedLanguage = params.get('lang') || 'German';
    const setSelectedLanguage = (id) => setParams({ lang: id }, { replace: true });
    const languages = COURSE_LANGUAGES;

    // When a link points at #course-list, bring the list into view.
    useEffect(() => {
        if (location.hash === '#course-list') {
            const el = document.getElementById('course-list');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [location.hash, location.search]);

    // 3. Filter the courses array based on the selected language tab
    const filteredCourses = coursesCard.filter(course => course.language === selectedLanguage);

    return (
        <>
            <section className="coursesCard" id="course-list">
                <div className="container">
                    
                    {/* --- NEW LANGUAGE TABS UI --- */}
                    <div className="language-selector">
                        {languages.map((lang) => (
                            <button 
                                key={lang.id}
                                className={`lang-tab ${selectedLanguage === lang.id ? 'active' : ''}`}
                                onClick={() => setSelectedLanguage(lang.id)}
                            >
                                {lang.label}
                            </button>
                        ))}
                    </div>

                    {/* --- FILTERED COURSE GRID --- */}
                    <div className="grid2">
                        {filteredCourses.length > 0 ? (
                            filteredCourses.map((val) => {
                                return (
                                    <div className="items shadow" key={val.id}>
                                        <div className="content flex">
                                            <div className="left">
                                                <div className="img">
                                                    <img src={val.cover} alt="" />
                                                </div>
                                            </div>
                                            <div className="text">
                                                <h1>{val.coursesName}</h1>
                                                <div className="rate">
                                                    <i className='fa fa-star'></i>
                                                    <i className='fa fa-star'></i>
                                                    <i className='fa fa-star'></i>
                                                    <i className='fa fa-star'></i>
                                                    <i className='fa fa-star'></i>
                                                    <label htmlFor="">(5.0)</label>
                                                </div>
                                                <div className="details">
                                                    {val.courTeacher.map((details, idx) => (
                                                        <React.Fragment key={idx}>
                                                            <div className="box">
                                                                <div className="dimg">
                                                                    <img src={details.dcover} alt="" />
                                                                </div>
                                                                <div className="para">
                                                                    <h4>{details.name}</h4>
                                                                </div>
                                                            </div>
                                                            <span>{details.totalTime}</span>
                                                        </React.Fragment>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="price">
                                            <h3>
                                                {val.priceAll} / {val.pricePer}
                                            </h3>
                                        </div>
                                        <button className='outline-btn' onClick={() => navigate('/enroll')}>ENROLL NOW !</button>
                                    </div>
                                )
                            })
                        ) : (
                            <div className="no-courses-msg" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px', color: 'grey' }}>
                                <h3>New levels for {selectedLanguage} are launching soon!</h3>
                            </div>
                        )}
                    </div>
                </div>
            </section>
        </>
    )
}

export default CoursesCard