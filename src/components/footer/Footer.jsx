import React, { useState, useEffect } from "react"
import { collection, getDocs } from "firebase/firestore"
import { db } from "../../firebase"
import { blog as fallbackData } from "../../dummydata"
import "./footer.css"
import { Link, useLocation } from 'react-router-dom';
import { openCookieSettings } from "../common/cookie/CookieConsent";

const Footer = () => {
  const location = useLocation();
  // Start with the static posts, then swap in the newest live posts from Firebase
  const [posts, setPosts] = useState(fallbackData);

  useEffect(() => {
    const fetchPosts = async () => {
      try {
        const snapshot = await getDocs(collection(db, "lgi-blog-posts"));
        const live = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        setPosts([...live.reverse(), ...fallbackData]);
      } catch (error) {
        console.error("Failed to load footer posts", error);
      }
    };
    fetchPosts();
  }, []);

  //Hide the footer on these specific pages
  if (location.pathname === '/login' || location.pathname === '/dashboard' || location.pathname === '/admin-blog' || location.pathname === '/set-password' || location.pathname.startsWith('/certificate/') || location.pathname.startsWith('/penpals')) {
    return null; 
  }

  return (
    <>
      <section className='newletter'>
        <div className='container flexSB'>
          <div className='left row'>
            <h1>Newsletter - Subscribe</h1>
            <span>Stay tuned and get the latest updates from LGI Foundation.</span>
          </div>
          <div className='right row'>
            <input type='text' placeholder='Enter email address' />
            <i className='fa fa-paper-plane'></i>
          </div>
        </div>
      </section>
      <footer>
        <div className='container padding'>
          <div className='box logo'>
            <h1>LGI FOUNDATION</h1>
            <span>LANGUAGES FOR GROWTH AND IMPACT</span>
            <p>An online learning platform making language education accessible globally without location barriers.</p>

            {/* Social Media Links */}
            <a href="https://shm.to/Langlopact" target="_blank" rel="noreferrer"><i className='fab fa-facebook-f icon'></i></a>
            <a href="https://x.com/langlopact?s=21" target="_blank" rel="noreferrer"><i className='fab fa-twitter icon'></i></a>
            <a href="https://shm.to/Qvvs06P" target="_blank" rel="noreferrer"><i className='fab fa-instagram icon'></i></a>
            <a href="https://shm.to/LGI" target="_blank" rel="noreferrer"><i className='fab fa-tiktok icon'></i></a>
            <a href="https://www.linkedin.com/company/languages-for-growth-and-impact/" target="_blank" rel="noreferrer"><i className='fab fa-linkedin-in icon'></i></a>
          </div>
          <div className='box link'>
            <h3>Explore</h3>
            <ul>
              <li><Link to="/about">About Us</Link></li>
              <li><Link to="/courses">Courses</Link></li>
              <li><Link to="/team">Team</Link></li>
              <li><Link to="/blog">Blog</Link></li>
              <li><Link to="/contact">Contact Us</Link></li>
            </ul>
          </div>
          <div className='box link'>
            <h3>Quick Links</h3>
            <ul>
              <li><Link to="/placement-test">Placement Test</Link></li>
              <li><Link to="/resources">Pricing</Link></li>
              <li><Link to="/terms">Terms & Conditions</Link></li>
              <li><Link to="/privacy">Privacy Policy</Link></li>
              <li><Link to="/imprint">Imprint</Link></li>
              <li><button type="button" className="footer-link-btn" onClick={openCookieSettings}>Cookie settings</button></li>
              <li><Link to="/feedback">Feedback</Link></li>
            </ul>
          </div>
          <div className='box'>
            <h3>Recent Post</h3>
            {posts.slice(0, 3).map((val) => (
              <Link
                to={`/blog/${val.id}`}
                key={val.id}
                style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}
              >
                <div className='items flexSB'>
                  <div className='img'>
                    <img src={val.cover} alt='' />
                  </div>
                  <div className='text'>
                    <span>
                      <i className='fa fa-calendar-alt'></i>
                      <label htmlFor=''>{val.date}</label>
                    </span>
                    <span>
                      <i className='fa fa-user'></i>
                      <label htmlFor=''>{val.type}</label>
                    </span>
                    <h4>{val.title.slice(0, 40)}...</h4>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className='box last'>
            <h3>Have Questions?</h3>
            <ul>
              <li>
                <i className='fa fa-map'></i>
                Abuja, Ibadan, Lagos, Online
              </li>
              <li>
                <i className='fa fa-phone-alt'></i>
                <a href="tel:+2348087553639">+234 808 755 3639</a>
              </li>
              <li>
                <i className='fa fa-paper-plane'></i>
                <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
      <div className='legal'>
        <p>
          Copyright © {new Date().getFullYear()} All rights reserved | LGI Foundation |{' '}
          <Link to="/privacy">Privacy Policy</Link> | <Link to="/imprint">Imprint</Link>
        </p>
      </div>
    </>
  )
}

export default Footer