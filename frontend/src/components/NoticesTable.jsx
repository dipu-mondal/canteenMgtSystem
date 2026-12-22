import { faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';

import { getNotices, deleteNotice } from '../lib/api';
import { monthOfNow } from '../lib/format';

function NoticesTable() {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getNotices()
      .then((data) => {
        setNotices(data.notices || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('এই নোটিশটি মুছে ফেলতে চান?')) return;
    try {
      await deleteNotice(id);
      setNotices((prev) => prev.filter((n) => n.id !== id));
    } catch (e) {
      alert('মুছে ফেলা ব্যর্থ হয়েছে।');
    }
  };

  if (loading) {
    return <div className="notices-loading">লোড হচ্ছে...</div>;
  }

  if (!notices || notices.length === 0) {
    return <div className="no-notices">কোনো নোটিশ পাওয়া যায়নি।</div>;
  }

  return (
    <div className="notices-container">
      <h3>নোটিশসমূহ</h3>
      <div className="notices-table">
        <table className="setup-table">
          <thead>
            <tr>
              <th>SL</th>
              <th>নোটিশ টাইটেল</th>
              <th>ইস্যু তারিখ</th>
              <th>অ্যাকশন</th>
            </tr>
          </thead>
          <tbody>
            {notices.map((n, i) => (
              <tr key={n.id}>
                <td>{i + 1}</td>
                <td>{n.title}</td>
                <td>{n.created_at ? new Date(n.created_at).toLocaleDateString('en-GB') : '-'}</td>
                <td>
                  <button
                    className="notice-delete"
                    onClick={() => handleDelete(n.id)}
                    aria-label="নোটিশ মুছুন"
                  >
                    <FontAwesomeIcon icon={faTrash} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default NoticesTable;
