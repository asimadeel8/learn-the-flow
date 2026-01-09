const vscode = require('vscode');
const { jsPDF } = require('jspdf');
const fs = require('fs');
const { GoogleGenerativeAI } = require("@google/generative-ai");

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
    let disposable = vscode.commands.registerCommand('learn-the-flow.explaincode', async function () {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage("No active editor found.");
            return;
        }

        // Fetch API Key from Settings
        const config = vscode.workspace.getConfiguration('learnTheFlow');
        const API_KEY = config.get('apiKey');

        if (!API_KEY || API_KEY.trim() === "") {
            vscode.window.showErrorMessage("API Key missing! Please go to Settings (Ctrl+,), search 'Learn The Flow', and paste your key.");
            return;
        }

        const genAI = new GoogleGenerativeAI(API_KEY);
        const codeText = editor.document.getText(editor.selection) || editor.document.getText();
        
        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Gemini is analyzing your code flow...",
            cancellable: false
        }, async () => {
            try {
                // Using the stable model identifier to avoid 404 errors
                const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
                
                const prompt = `Explain this code flow step-by-step and summarize its purpose:\n\n${codeText}`;
                const result = await model.generateContent(prompt);
                const explanation = result.response.text();

                // Show Explanation in a Webview Panel
                const panel = vscode.window.createWebviewPanel(
                    'codeExplain', 
                    'Code Explanation', 
                    vscode.ViewColumn.Two, 
                    {}
                );
                panel.webview.html = `<html><body style="font-family: sans-serif; padding: 20px; line-height: 1.6; background-color: #1e1e1e; color: white;">
                    <h2 style="color: #007acc;">AI Analysis</h2>
                    <div style="white-space: pre-wrap;">${explanation}</div>
                </body></html>`;

                // Ask to save as PDF
                const answer = await vscode.window.showInformationMessage("Would you like to download this as a PDF?", "Yes", "No");
                if (answer === "Yes") {
                    await saveToPdf(explanation, codeText);
                }

            } catch (err) {
                if (err.message.includes("404")) {
                    vscode.window.showErrorMessage("Model not found (404). Checking your API key permissions...");
                    // Fix for the listModels error: it's a direct method of the genAI instance
                    try {
                        const modelList = await genAI.listModels();
                        console.log("Your available models are: ", modelList);
                    } catch (listErr) {
                        console.error("Could not list models: ", listErr.message);
                    }
                } else {
                    vscode.window.showErrorMessage("AI Error: " + err.message);
                }
            }
        });
    });

    context.subscriptions.push(disposable);
}

async function saveToPdf(explanation, code) {
    const fileUri = await vscode.window.showSaveDialog({ 
        filters: { 'PDF': ['pdf'] },
        defaultUri: vscode.Uri.file('Code_Analysis.pdf')
    });
    
    if (!fileUri) return;

    const doc = new jsPDF();
    const pageWidth = 180;
    const pageHeight = 275; 
    let cursorY = 20;

    doc.setFontSize(18);
    doc.text("Code Flow Report", 10, 15);
    doc.setFontSize(10);
    
    const fullText = `AI EXPLANATION:\n${explanation}\n\nORIGINAL CODE:\n${code}`;
    const lines = doc.splitTextToSize(fullText, pageWidth);

    lines.forEach(line => {
        if (cursorY > pageHeight) {
            doc.addPage();
            cursorY = 20;
        }
        doc.text(line, 10, cursorY);
        cursorY += 7;
    });

    fs.writeFileSync(fileUri.fsPath, Buffer.from(doc.output('arraybuffer')));
    vscode.window.showInformationMessage("PDF Saved Successfully!");
}

function deactivate() {}

module.exports = { activate, deactivate };