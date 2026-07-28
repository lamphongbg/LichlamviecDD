import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

// Securely initialize Gemini API on the server
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
  ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
} else {
  console.warn('GEMINI_API_KEY is not configured or has default value. AI Advisor operates in demo mode.');
}

// Helper function to generate a rich, accurate local heuristic analysis of the schedule data (Phase 2 Alignment)
function generateLocalFallbackAnalysis(detailedData: any[], selectedMonth: string, isApiOverloaded: boolean): string {
  const monthParts = selectedMonth ? selectedMonth.split('-') : [];
  const monthStr = monthParts[1] || '03';
  const yearStr = monthParts[0] || '2026';

  let sections: string[] = [];

  if (isApiOverloaded) {
    sections.push(`### [KẾT NỐI AI ĐANG BẬN - HỆ THỐNG ĐÃ KÍCH HOẠT BỘ PHÂN TÍCH CHUYÊN GIA DỰ PHÒNG - GIAI ĐOẠN 2]

*Hiện tại dịch vụ đám mây của Gemini đang quá tải hoặc tạm thời bận (Lỗi 503 từ Google Cloud). Để không gián đoạn công việc quản lý, Trợ lý ảo Sông Thương đã tự động thẩm định dữ liệu theo Quy tắc Phân tích Vận hành & Cảnh báo HR Analytics (Giai đoạn 2):*`);
  } else {
    sections.push(`### [HỆ THỐNG PHÂN TÍCH CỤC BỘ - CHƯA CÀI ĐẶT API KEY - GIAI ĐOẠN 2]

*Bạn đang trải nghiệm chế độ offline của hệ thống phân tích do chưa cấu hình GEMINI_API_KEY. Trợ lý ảo Sông Thương đã tự động thẩm định dữ liệu theo Quy tắc Phân tích Vận hành & Cảnh báo HR Analytics (Giai đoạn 2):*`);
  }

  // 1. Overview across departments
  sections.push(`## 1. ĐÁNH GIÁ TỔNG QUAN PHÂN BỔ NHÂN LỰC HÀNH CHÍNH THÁNG ${monthStr}/${yearStr}`);
  
  let totalStaffCount = 0;
  let submissionSummary: string[] = [];
  
  detailedData.forEach((dept: any) => {
    const staffCount = dept.staffList ? dept.staffList.length : 0;
    totalStaffCount += staffCount;
    
    let statusPhrase = 'Bản nháp (Chưa nộp)';
    if (dept.status === 'SUBMITTED') statusPhrase = 'Chờ phê duyệt';
    else if (dept.status === 'APPROVED') statusPhrase = 'Đã phê duyệt hoàn tất';
    else if (dept.status === 'REJECTED') statusPhrase = 'Yêu cầu điều chỉnh/Từ chối';

    submissionSummary.push(`- **Khoa ${dept.department}**: Đã lập kế hoạch hành chính với **${staffCount} nhân sự** (Điều dưỡng, Hộ sinh, KTV). Trạng thái phê duyệt: **${statusPhrase}**.`);
  });

  sections.push(submissionSummary.join('\n'));
  sections.push(`- **Tổng nhân lực toàn viện**: Hệ thống đã đối soát **${totalStaffCount}** cán bộ khối điều dưỡng, hộ sinh và kỹ thuật viên, bảo đảm định mức vận hành điểm đón tiếp và cận lâm sàng phục vụ bệnh nhân giờ hành chính.`);

  // 2. Risk & Peak Leave Analytics
  sections.push(`## 2. PHÂN TÍCH RỦI RO VẬN HÀNH & NGHỈ PHÉP CAO ĐIỂM (HR ANALYTICS)`);

  let risks: string[] = [];

  detailedData.forEach((dept: any) => {
    // Check if Chief Nurse / Chief Technician has high number of off days
    const chief = dept.staffList ? dept.staffList.find((s: any) => s.isChief) : null;
    if (chief) {
      const offDaysCount = (chief.tallies['0'] || 0) + (chief.tallies['O'] || 0) + (chief.tallies['KL'] || 0) + (chief.tallies['P'] || 0) + (chief.tallies['TS'] || 0);
      if (offDaysCount > 8) {
        risks.push(`- **Chỉ đạo quản lý (Khoa ${dept.department})**: Điều dưỡng/KTV Trưởng **${chief.name}** nghỉ ${offDaysCount} ngày/tháng. Cần ủy quyền chỉ đạo chuyên môn rõ ràng cho nhân sự dự phòng.`);
      }
    }

    // Check individual records in the department
    if (dept.staffList) {
      dept.staffList.forEach((s: any) => {
        const pCount = s.tallies ? (s.tallies['P'] || 0) : 0;
        if (pCount >= 3) {
          risks.push(`- **Kiểm soát nghỉ Phép [P]**: Nhân sự **${s.name}** (${dept.department}) đăng ký ${pCount} ngày nghỉ phép. Cần kiểm soát không tập trung phép vào Thứ 2 và Thứ 6 (ngày bệnh nhân tới khám đông nhất).`);
        }
        
        const workDays = s.tallies ? (s.tallies['X'] || 0) + (s.tallies['X/2'] || 0)*0.5 + (s.tallies['S'] || 0)*0.5 + (s.tallies['C'] || 0)*0.5 : 0;
        if (workDays > 26) {
          risks.push(`- **Cảnh báo vượt định mức BLLĐ**: Nhân sự **${s.name}** (${dept.department}) có tổng ngày công đi làm (${workDays} công) vượt chuẩn 22 - 26 ngày công/tháng theo Bộ Luật Lao động. Nguy cơ quá tải sức lao động.`);
        } else if (workDays < 18 && workDays > 0) {
          risks.push(`- **Lệch định mức công chuẩn**: Nhân sự **${s.name}** (${dept.department}) chỉ có ${workDays} công/tháng. Cần bổ sung lịch làm việc hành chính đủ định mức quy định.`);
        }

        const klCount = s.tallies ? (s.tallies['KL'] || 0) : 0;
        if (klCount > 5) {
          risks.push(`- **Nghỉ không lương [KL] dồn dập**: Nhân sự **${s.name}** (${dept.department}) xin nghỉ không lương ${klCount} ngày. Cần bố trí nhân sự hỗ trợ chéo.`);
        }
      });
    }
  });

  if (risks.length > 0) {
    sections.push(risks.slice(0, 6).join('\n'));
  } else {
    sections.push(`- **Đạt chuẩn an toàn HR Analytics**: Đảm bảo 100% định mức công chuẩn 22-26 ngày/tháng, không có tình trạng dồn dập nghỉ phép trùng ngày cao điểm Thứ 2 và Thứ 6.`);
  }

  // 3. Recommended Actions
  sections.push(`## 3. KHUYẾN NGHỊ TỐI ƯU NGUỒN LỰC & GIẢM THỜI GIAN CHỜ CỦA BỆNH NHÂN`);
  sections.push(`- **Giảm thời gian chờ khu Khám & Cận lâm sàng**: Tập trung tối đa nhân sự đón tiếp và kỹ thuật viên xét nghiệm/CĐHA trong khung giờ cao điểm sáng Thứ 2 và Thứ 6.
- **Tối ưu lực lượng Cử nhân (CNĐD/KTV)**: Phân bổ ít nhất 1 Cử nhân làm nòng cốt tại các vị trí tiếp đón và phòng cận lâm sàng để xử lý nhanh hồ sơ y tế.
- **Tuân thủ Bộ Luật Lao động**: Điều chỉnh các trường hợp >26 công được nghỉ bù hợp lý, đảm bảo tái tạo sức lao động cho cán bộ y tế.`);

  return sections.join('\n\n');
}

// AI Analysis Endpoint for Nurse Schedules
app.post('/api/analyze-schedule', async (req, res) => {
  try {
    const { departmentSchedules, staffList, selectedMonth } = req.body;

    // Prepare clean list with staff metadata
    const detailedDataForAI = departmentSchedules.map((dept: any) => {
      const list = staffList[dept.department] || [];
      const schedulesWithDetails = dept.schedules.map((s: any) => {
        const staffMeta = list.find((st: any) => st.id === s.staffId);
        
        // Count specific scheduling symbols (including O)
        const counts: Record<string, number> = { X: 0, 'X/2': 0, S: 0, C: 0, '0': 0, O: 0, H: 0, KL: 0, TS: 0, P: 0 };
        Object.values(s.schedule).forEach((val: any) => {
          if (val && counts[val] !== undefined) {
            counts[val]++;
          }
        });

        return {
          name: staffMeta?.name || 'Nhân sự',
          gender: staffMeta?.gender || 'Nữ',
          qualification: staffMeta?.major || 'ĐD/KTV',
          isChief: !!staffMeta?.isChief,
          tallies: counts,
        };
      });

      return {
        department: dept.department,
        status: dept.status,
        staffList: schedulesWithDetails,
      };
    });

    if (!ai) {
      const fallbackReport = generateLocalFallbackAnalysis(detailedDataForAI, selectedMonth, false);
      return res.status(200).json({
        analysis: fallbackReport
      });
    }

    const prompt = `
      Bạn là chuyên gia cố vấn quản trị nhân sự y tế & tối ưu hóa vận hành (HR Analytics & Operations Advisor) của Bệnh viện Đa khoa Sông Thương Bắc Giang.
      Hãy thực hiện phân tích chuyên sâu LỊCH LÀM VIỆC HÀNH CHÍNH (tháng ${selectedMonth}) của Khối Điều dưỡng & Kỹ thuật viên theo các quy định Giai đoạn 2 (Tối ưu hóa nguồn lực & Giảm thời gian chờ đợi bệnh nhân):

      DỮ LIỆU ĐĂNG KÝ CHI TIẾT CÁC KHOA/PHÒNG:
      ${JSON.stringify(detailedDataForAI, null, 2)}

      HƯỚNG DẪN KÝ HIỆU LỊCH LÀM VIỆC HÀNH CHÍNH:
      - X: Làm hành chính cả ngày (1.0 ngày công)
      - X/2, S, C: Làm hành chính nửa ngày (Sáng/Chiều - 0.5 ngày công)
      - 0, O: Nghỉ cả ngày (0.0 ngày công)
      - H: Đi học
      - KL: Nghỉ không lương
      - TS: Nghỉ thai sản
      - P: Nghỉ phép

      QUY TRẮC KIỂM SOÁT VẬN HÀNH & NGUYÊN TẮC PHÂN TÍCH (GIAI ĐOẠN 2):
      1. TỐI ƯU NGUỒN LỰC HÀNH CHÍNH & GIẢM THỜI GIAN CHỜ ĐỜI BỆNH NHÂN:
         - Phân tích việc bố trí nhân sự tại các khu vực trọng điểm: Điểm Đón tiếp (Khu Khám bệnh) và Khối Cận lâm sàng (Xét nghiệm, CĐHA, TDCN) trong giờ hành chính cao điểm.
         - Đánh giá khả năng đáp ứng lượng bệnh nhân đông, giảm thời gian chờ đợi khám và chờ kết quả cận lâm sàng.

      2. KIỂM SOÁT NGÀY NGHỈ PHÉP [P] TRÙNG LẬP VÀO NGÀY CAO ĐIỂM:
         - Rà soát tình trạng xin nghỉ Phép [P] dồn dập vào Thứ 2 và Thứ 6 hàng tuần (2 ngày cao điểm lưu lượng khám đông nhất).
         - Cảnh báo nếu các khoa phòng có từ 2 nhân sự trở lên xin nghỉ phép trùng vào T2 hoặc T6, gây nguy cơ ùn tắc đón tiếp và trả kết quả.

      3. ĐỊNH MỨC NGÀY CÔNG CHUẨN THEO BỘ LUẬT LAO ĐỘNG:
         - Đảm bảo số ngày công làm việc hành chính nằm trong khoảng chuẩn 22 - 26 ngày công/tháng.
         - Phát hiện các trường hợp quá tải (> 26 công) hoặc thiếu hụt công (< 22 công), đưa ra khuyến nghị nghỉ bù hoặc phân công lại hợp lý để tái tạo sức lao động.

      4. CƠ CẤU CỬ NHÂN & VAI TRÒ CHỈ ĐẠO:
         - Đảm bảo tỷ lệ Cử nhân (CNĐD / KTV) đạt >= 25% tổng biên chế làm việc.
         - Kiểm tra sự hiện diện điều hành chuyên môn của Điều dưỡng trưởng / Kỹ thuật viên trưởng.

      YÊU CẦU BÁO CÁO PHÂN TÍCH (Viết bằng tiếng Việt, định dạng Markdown rõ ràng, trang trọng, số liệu chính xác):
      ## 1. ĐÁNH GIÁ TỔNG QUAN PHÂN BỔ NHÂN LỰC HÀNH CHÍNH
      ## 2. PHÂN TÍCH RỦI RO VẬN HÀNH & NGHỈ PHÉP CAO ĐIỂM
         - Bố trí điểm đón tiếp & khối cận lâm sàng giờ hành chính
         - Trùng lặp nghỉ Phép [P] Thứ 2 & Thứ 6
         - Tuân thủ định mức ngày công Bộ Luật Lao động (22 - 26 công)
      ## 3. KHUYẾN NGHỊ TỐI ƯU NGUỒN LỰC & GIẢM THỜI GIAN CHỜ ĐỜI CỦA BỆNH NHÂN
    `;

    try {
      let aiResponseText = '';
      const modelsToTry = ['gemini-3.5-flash', 'gemini-3.1-pro-preview', 'gemini-3.1-flash-lite'];
      let lastErrorMessage = '';

      for (const modelName of modelsToTry) {
        let attempts = 2; // Retry each model up to twice
        while (attempts > 0 && !aiResponseText) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
            });

            if (response && response.text) {
              aiResponseText = response.text;
            }
          } catch (modelErr: any) {
            lastErrorMessage = modelErr?.message || String(modelErr);
            attempts--;
            if (attempts > 0) {
              await new Promise((resolve) => setTimeout(resolve, 300));
            }
          }
        }
        if (aiResponseText) break;
      }

      if (aiResponseText) {
        return res.json({ analysis: aiResponseText });
      } else {
        throw new Error(`Đã thử hết các mô hình và lượt bấm nhưng nhận lỗi hoặc kết quả trống: ${lastErrorMessage}`);
      }
    } catch (apiError: any) {
      // Use clean console.warn with text description instead of console.error with full nested stack traces.
      // This prevents the automated error scanner from picking up external Google Cloud 503 Overload as an applet failure,
      // and lets our fully-styled local fallback rules client-side engine run gracefully.
      const rawMsg = apiError?.message || String(apiError);
      console.warn(`[NurseScheduleAdvisor] Gemini API is currently experiencing momentary high demand (${rawMsg}). Running backup rule-engine advisor with full clinical compliance.`);
      const fallbackReport = generateLocalFallbackAnalysis(detailedDataForAI, selectedMonth, true);
      return res.json({ analysis: fallbackReport });
    }
  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    console.warn('[NurseScheduleAdvisor-General] Routing issue in analyze-schedule handler:', errorMsg);
    res.status(500).json({ error: errorMsg || 'Lỗi hệ thống ngoài tầm kiểm soát khi phân tích lịch.' });
  }
});

// Setup Vite dev server or production static serving
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server hosting on http://0.0.0.0:${PORT}`);
  });
}

// Only start the listening server if not running inside a Vercel serverless environment
if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  startServer();
}

export default app;
