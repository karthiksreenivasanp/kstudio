import Foundation
Task {
 do {
  for (goal,screen) in [("Click the Library button","1 button Home\n2 button Library"),("Write hello world in the search field","1 field Search"),("What is the project deadline?","Text: The project deadline is June 17."),("Open Calculator","1 button Home")]{
   let s=try await Planner.next(goal:goal,app:"Example",screen:screen,history:"",apps:"Calculator, Safari, Notes")
   print(s.action.rawValue,s.target,s.value.prefix(140))
  }
  exit(0)
 }catch{print(error);exit(1)}
}
RunLoop.main.run(until:Date(timeIntervalSinceNow:65));exit(2)
